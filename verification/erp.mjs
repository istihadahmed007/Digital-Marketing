import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { bookingTotals, bookingRate } from '../src/lib/booking-money.ts';
const usd = {currency:'USD',exchange_rate:122,customer_price:500,supplier_cost:450};
const bdt = {currency:'BDT',exchange_rate:1,customer_price:50000,supplier_cost:45000};
assert.deepEqual(bookingTotals([usd,bdt]),{sales:111000,costs:99900,profit:11100});
assert.equal(bookingTotals([{...usd,customer_price:0.01,exchange_rate:1.5}]).sales,0.02);
assert.equal(bookingRate('BDT',122),1);
for (const value of [0,-1,Infinity,undefined]) assert.throws(()=>bookingRate('USD',value));
console.log('PASS currency totals, rounding, base currency and four invalid rates');
const db=new PGlite();
const read = name=>readFileSync('supabase/migrations/'+name+'.sql','utf8');
const base=read('20261213000001_azraq_erp_platform_and_security');
const id='00000000-0000-4000-8000-000000000001';
await db.exec(`
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select '${id}'::uuid $$;
create function public.has_workspace_role(uuid,text[]) returns boolean language sql as $$
  select coalesce(current_setting('app.test_role',true),'owner')=any($2)
$$;
create function public.is_workspace_member(uuid) returns boolean language sql as $$ select true $$;
create table auth.users(id uuid primary key);
create table workspaces(id uuid primary key);
create table contacts(id uuid primary key,workspace_id uuid);
create table suppliers(like contacts including all);
create table deals(like contacts including all);
create table quotations(id uuid primary key,workspace_id uuid,contact_id uuid,status text,updated_at timestamptz);
create table activities(workspace_id uuid,contact_id uuid,type text,title text,description text,user_id uuid,is_customer_visible boolean);
insert into contacts values ('${id}','${id}');
insert into workspaces values ('${id}');
insert into auth.users values ('${id}');
insert into quotations values ('${id}','${id}','${id}','accepted',now());
${base.slice(base.indexOf('create table if not exists public.travel_bookings'),base.indexOf('create index if not exists idx_bookings_workspace'))}
${read('20261216000001_atomic_booking')}
`);
const booking={workspace_id:id,contact_id:id,quotation_id:id,booking_reference:'BK1',booking_type:'flight',title:'Trip',destination:'Dubai',travel_start_date:'2027-01-10',status:'confirmed',...usd,tax_amount:0,discount_amount:0,flight_details:{},hotel_details:{},package_details:{},itinerary:[]};
const save=(type,b=booking)=>db.query('select create_travel_booking_atomic($1,$2) as result',[JSON.stringify(b),JSON.stringify([{full_name:'A',passenger_type:type,is_primary:true}])]);
const state=async()=> (await db.query('select status,(select count(*)::int from travel_bookings) bookings,(select count(*)::int from activities) events from quotations')).rows[0];
await assert.rejects(save('invalid'),/passenger_type/);
assert.deepEqual(await state(),{status:'accepted',bookings:0,events:0});
await assert.rejects(save('adult',{...booking,workspace_id:'00000000-0000-4000-8000-000000000002'}),/Invalid booking contact/);
await db.exec("alter table activities add constraint reject_event check(type <> 'booking')");
await assert.rejects(save('adult'),/reject_event/);
assert.deepEqual(await state(),{status:'accepted',bookings:0,events:0});
await db.exec('alter table activities drop constraint reject_event');
assert.equal((await save('adult')).rows[0].result.passengers.length,1);
await assert.rejects(save('adult',{...booking,booking_reference:'BK2'}),/Quotation unavailable/);
assert.deepEqual(await state(),{status:'converted',bookings:1,events:1});
console.log('PASS passenger rollback, workspace mismatch, activity rollback, successful conversion, duplicate rejection');
await db.exec(`
create table payments(workspace_id uuid, amount int);
create table receipts(workspace_id uuid, amount int);
alter table payments enable row level security;
alter table receipts enable row level security;
grant select, insert, update, delete on payments, receipts to authenticated;
${read('20261216000000_finance_permissions')}
set role authenticated;
`);
for (const table of ['payments','receipts']) {
  await db.exec("set app.test_role='accountant'");
  await db.exec(`insert into ${table} values ('${id}',100)`);
  await db.exec(`update ${table} set amount=120`);
  for (const role of ['member','sales']) {
    await db.exec(`set app.test_role='${role}'`);
    await assert.rejects(db.exec(`insert into ${table} values ('${id}',1)`), /row-level security/);
    await db.exec(`update ${table} set amount=0; delete from ${table}`);
    assert.deepEqual((await db.query(`select amount from ${table}`)).rows,[{amount:120}]);
  }
}
console.log('PASS payment and receipt policies for accountant, sales and member');
await db.close();
