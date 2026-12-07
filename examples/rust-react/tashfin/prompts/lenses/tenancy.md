When the diff touches tenant data, a route, a query or a cache key. Every read and write is scoped to the caller's
tenant: the tenant comes from the auth layer, queries go through `crates/db` so row-level security applies, cache and
storage keys include the tenant, and ids from the client are checked before use. A path that returns or changes
another tenant's data is Critical.
