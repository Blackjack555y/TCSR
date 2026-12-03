-- Wompi puede anular (VOIDED) un pago que ya se aprobó y acreditó. En ese caso se
-- descuenta del saldo lo que quede de esa compra. Si el cliente ya gastó parte,
-- se descuenta lo que haya y la compra queda marcada para revisarla a mano.

alter type public.estado_compra add value if not exists 'anulada';
alter type public.motivo_movimiento add value if not exists 'anulacion';

-- Devuelve: no_existe | ya_anulada | no_aprobada | otra_transaccion | anulada | anulada_parcial.
create function public.anular_compra(p_referencia text, p_transaccion_id text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  c public.compras;
  v_disponibles integer;
  v_descuento integer;
begin
  select * into c from public.compras where referencia = p_referencia for update;
  if not found then return 'no_existe'; end if;
  if c.estado = 'anulada' then return 'ya_anulada'; end if;
  if c.estado <> 'aprobada' then return 'no_aprobada'; end if;
  -- Solo la transacción que acreditó la compra puede anularla.
  if c.wompi_transaccion_id is distinct from p_transaccion_id then return 'otra_transaccion'; end if;

  select s.disponibles into v_disponibles from public.saldos s
   where s.usuario_id = c.usuario_id and s.tipo = c.tipo for update;
  v_descuento := least(c.cantidad, coalesce(v_disponibles, 0));

  update public.compras set estado = 'anulada', resuelta_en = now() where id = c.id;

  if v_descuento > 0 then
    update public.saldos set disponibles = disponibles - v_descuento
     where usuario_id = c.usuario_id and tipo = c.tipo;
    insert into public.movimientos_saldo (usuario_id, tipo, delta, motivo, compra_id)
    values (c.usuario_id, c.tipo, -v_descuento, 'anulacion', c.id);
  end if;

  return case when v_descuento < c.cantidad then 'anulada_parcial' else 'anulada' end;
end $$;

-- Una compra anulada no se vuelve a aprobar si Wompi reenvía un evento viejo.
create or replace function public.aprobar_compra(p_referencia text, p_transaccion_id text, p_monto_centavos bigint, p_medio_pago text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  c public.compras;
begin
  select * into c from public.compras where referencia = p_referencia for update;
  if not found then return 'no_existe'; end if;
  if c.estado = 'aprobada' then return 'ya_aprobada'; end if;
  if c.estado = 'anulada' then return 'anulada'; end if;
  if p_monto_centavos <> c.total::bigint * 100 then return 'monto_no_coincide'; end if;

  -- Una compra rechazada se puede aprobar: el cliente pudo reintentar el pago con la misma referencia.
  update public.compras
     set estado = 'aprobada', wompi_transaccion_id = p_transaccion_id,
         medio_pago = p_medio_pago, resuelta_en = now()
   where id = c.id;

  insert into public.saldos (usuario_id, tipo, disponibles) values (c.usuario_id, c.tipo, c.cantidad)
  on conflict (usuario_id, tipo) do update set disponibles = public.saldos.disponibles + excluded.disponibles;

  insert into public.movimientos_saldo (usuario_id, tipo, delta, motivo, compra_id)
  values (c.usuario_id, c.tipo, c.cantidad, 'compra', c.id);

  return 'aprobada';
end $$;

revoke execute on function public.anular_compra(text, text) from public, anon, authenticated;
grant execute on function public.anular_compra(text, text) to service_role;
