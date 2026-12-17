-- Run as the caller, retaining existing workspace policies.
create or replace function public.create_travel_booking_atomic(booking jsonb, passengers jsonb)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  b public.travel_bookings;
  saved jsonb;
begin
  b := jsonb_populate_record(null::public.travel_bookings, booking);
  if auth.uid() is null or not public.has_workspace_role(
    b.workspace_id, array['owner', 'admin', 'travel_consultant', 'member']
  ) then raise exception 'Booking permission required'; end if;
  if not exists (
    select 1 from public.contacts where id=b.contact_id and workspace_id=b.workspace_id
  ) then raise exception 'Invalid booking contact'; end if;
  if b.supplier_id is not null and not exists (
    select 1 from public.suppliers where id=b.supplier_id and workspace_id=b.workspace_id
  ) then raise exception 'Invalid supplier'; end if;
  if b.currency='BDT' then b.exchange_rate := 1; end if;
  b.passenger_count := greatest(1,jsonb_array_length(passengers));
  if b.quotation_id is not null then
    update public.quotations set status='converted', updated_at=now()
      where id=b.quotation_id and workspace_id=b.workspace_id and contact_id=b.contact_id
        and status in ('draft','sent','accepted');
    if not found then raise exception 'Quotation unavailable for conversion'; end if;
  end if;
  insert into public.travel_bookings (
    workspace_id,
    booking_reference,
    contact_id,
    quotation_id,
    supplier_id,
    booking_type,
    title,
    origin,
    destination,
    travel_start_date,
    travel_end_date,
    status,
    pnr_or_confirmation,
    supplier_reference,
    currency,
    exchange_rate,
    customer_price,
    supplier_cost,
    tax_amount,
    discount_amount,
    flight_details,
    hotel_details,
    package_details,
    itinerary,
    passenger_count,
    customer_notes,
    internal_notes, assigned_to, created_by
  ) values (
    b.workspace_id,
    b.booking_reference,
    b.contact_id,
    b.quotation_id,
    b.supplier_id,
    b.booking_type,
    b.title,
    b.origin,
    b.destination,
    b.travel_start_date,
    b.travel_end_date,
    b.status,
    b.pnr_or_confirmation,
    b.supplier_reference,
    b.currency,
    b.exchange_rate,
    b.customer_price,
    b.supplier_cost,
    b.tax_amount,
    b.discount_amount,
    b.flight_details,
    b.hotel_details,
    b.package_details,
    b.itinerary,
    b.passenger_count,
    b.customer_notes,
    b.internal_notes, auth.uid(), auth.uid()
  ) returning * into b;
  with inserted as (
    insert into public.travel_booking_passengers
      (workspace_id,booking_id,full_name,passenger_type,passport_number,passport_expiry,nationality,ticket_number,is_primary)
    select b.workspace_id,b.id,nullif(trim(p.full_name),''),p.passenger_type,p.passport_number,
      p.passport_expiry,p.nationality,p.ticket_number,p.is_primary
    from jsonb_populate_recordset(null::public.travel_booking_passengers,passengers) p
    returning *
  ) select coalesce(jsonb_agg(to_jsonb(i) order by i.is_primary desc),'[]'::jsonb) into saved from inserted i;
  insert into public.activities (workspace_id,contact_id,type,title,description,user_id,is_customer_visible)
    values (b.workspace_id,b.contact_id,'booking',format('Booking %s (%s)',b.booking_reference,b.status),
      format('%s to %s departing %s.',b.title,b.destination,b.travel_start_date),auth.uid(),true);
  return to_jsonb(b) || jsonb_build_object('passengers',saved);
end $$;
revoke all on function public.create_travel_booking_atomic(jsonb,jsonb) from public;
grant execute on function public.create_travel_booking_atomic(jsonb,jsonb) to authenticated;
