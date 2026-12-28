-- Real questions people asked in Search Arena, with the answer and the list of pages the AI had in front of it.
--   clickhouse local -q "$(cat answers.sql)" > answers.jsonl
-- arena.parquet: https://huggingface.co/datasets/lmarena-ai/search-arena-24k (the questions are CC-BY-4.0; the answers
-- fall under the terms of the companies whose AIs wrote them, so none are here).
WITH both AS (
  SELECT messages_a AS m, system_a_metadata.web_search_trace AS trace, model_a AS model, timestamp, languages, turn FROM file('arena.parquet')
  UNION ALL
  SELECT messages_b, system_b_metadata.web_search_trace, model_b, timestamp, languages, turn FROM file('arena.parquet')
)
SELECT m[1].content AS q, m[2].content AS answer, trace, model, toString(timestamp) AS at
FROM both
WHERE has(languages, 'English') AND turn = 1 AND length(m) = 2 AND startsWith(assumeNotNull(model), 'sonar') AND NOT endsWith(model, 'wo-search')
FORMAT JSONEachRow
