WITH input AS (
  SELECT :partition_no::integer AS partition_no,:observation::text AS observation,
         :execution::text AS execution,:ordinal::integer AS ordinal,:empty_intent::text AS empty_intent,
         :previous::text AS previous,:writer_receipt::text AS writer_receipt
), locked AS (
  SELECT o.observation FROM search.public_filter_observation o
  JOIN input i ON (o.partition_no,o.observation)=(i.partition_no,i.observation)
  WHERE o.state='open' AND o.consumer_work=:old_work::text FOR UPDATE OF o
), current_execution AS MATERIALIZED (
  SELECT e.id FROM locked o JOIN input i ON i.observation=o.observation
  JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(i.partition_no,i.observation,i.execution)
  WHERE e.repair_settlement IS NOT DISTINCT FROM NULLIF(i.previous,'') FOR UPDATE OF e
), inserted AS (
  INSERT INTO search.public_filter_repair_page(partition_no,observation,execution,ordinal,has_repairs,intent)
  SELECT i.partition_no,i.observation,i.execution,i.ordinal,false,i.empty_intent FROM input i
  WHERE i.empty_intent<>'' AND EXISTS (SELECT FROM current_execution)
  ON CONFLICT DO NOTHING RETURNING ordinal
), effect AS (
  INSERT INTO search.public_filter_repair_effect(partition_no,observation,execution,page,item,receipt)
  SELECT i.partition_no,i.observation,i.execution,i.ordinal,0,i.writer_receipt FROM input i
  WHERE i.writer_receipt<>'' AND EXISTS (SELECT FROM current_execution)
    AND EXISTS (SELECT FROM search.public_filter_repair_page p
      WHERE (p.partition_no,p.observation,p.execution,p.ordinal)=(i.partition_no,i.observation,i.execution,i.ordinal)
        AND p.has_repairs)
  ON CONFLICT (partition_no,observation,execution,page,item) DO SELECT FOR SHARE
  RETURNING receipt
), advanced AS (
  UPDATE search.public_filter_execution e SET repair_settlement=:settlement::text
  FROM input i
  WHERE (e.partition_no,e.observation)=(i.partition_no,i.observation) AND e.id=i.execution
    AND EXISTS (SELECT FROM current_execution)
    AND (i.writer_receipt='' OR EXISTS (SELECT FROM effect WHERE receipt=i.writer_receipt))
    AND (i.empty_intent='' OR EXISTS (SELECT FROM inserted) OR EXISTS (
      SELECT FROM search.public_filter_repair_page page
      WHERE (page.partition_no,page.observation,page.execution,page.ordinal)=(i.partition_no,i.observation,i.execution,i.ordinal)
        AND NOT page.has_repairs AND page.intent=i.empty_intent
    )) RETURNING e.id
) UPDATE search.public_filter_observation o SET consumer_work=:next_work::text
FROM input i WHERE (o.partition_no,o.observation)=(i.partition_no,i.observation)
  AND EXISTS (SELECT 1 FROM advanced) RETURNING o.observation;
