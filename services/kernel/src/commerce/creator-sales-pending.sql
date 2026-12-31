-- One ordered due seek for each of the home's sixteen routes. A long run of
-- future orders on an earlier route cannot bury a due order on the next one.
SELECT due.route, due.order_id AS "orderId"
FROM generate_series(:first_route::integer, :first_route::integer + 15) AS home(route)
CROSS JOIN LATERAL (
  SELECT w.route, w.order_id FROM commerce.creator_sale_work w
  WHERE w.route = home.route AND w.state = 'pending' AND w.next_run <= statement_timestamp()
  ORDER BY w.next_run, w.order_id LIMIT 1
) AS due
ORDER BY due.route LIMIT 1;
