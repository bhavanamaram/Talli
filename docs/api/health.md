# GET /api/v1/health

Public loopback readiness probe. No request body or tenant data.
Returns JSON {"status":"UP"} with 200 when JDBC can resolve the talli schema,
or {"status":"DOWN"} with 503 on missing schema or database access failure.
Startup migration failures can prevent HTTP startup altogether.
