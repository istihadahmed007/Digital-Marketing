-- Keep customer portal SELECT policies intact. No staff hard deletes.
drop policy if exists "Finance isolation: payments" on public.payments;
create policy "payments staff read" on public.payments
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "payments finance insert" on public.payments
  for insert to authenticated with check (
    public.has_workspace_role(workspace_id, array['owner','admin','accountant'])
  );
create policy "payments finance update" on public.payments
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin','accountant']))
  with check (public.has_workspace_role(workspace_id, array['owner','admin','accountant']));

-- Keep customer portal SELECT policies intact. No staff hard deletes.
drop policy if exists "Staff isolation: receipts" on public.receipts;
create policy "receipts staff read" on public.receipts
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "receipts finance insert" on public.receipts
  for insert to authenticated with check (
    public.has_workspace_role(workspace_id, array['owner','admin','accountant'])
  );
create policy "receipts finance update" on public.receipts
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin','accountant']))
  with check (public.has_workspace_role(workspace_id, array['owner','admin','accountant']));
