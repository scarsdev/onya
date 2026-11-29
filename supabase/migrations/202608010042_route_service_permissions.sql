-- PostgREST Edge Function writes use the service role. Grant only the row
-- operations needed by the resolver; authenticated app clients remain read-only.

grant select, insert, update on public.delivery_route_geometry to service_role;

