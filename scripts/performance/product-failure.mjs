// Aggregate fixed classes only. A Problem can include private ids or a user-supplied detail.
export function productHttpFailure(status, bytes) {
  const label = 'HTTP ' + status;
  if (status !== 503) return label;
  let problem;
  try {
    problem = JSON.parse(bytes.toString('utf8'));
  } catch {
    return label;
  }
  if (problem?.code === 'dependency_unavailable' && problem.detail === 'The reading page changed during hydration')
    return label + ' changed reading page';
  const code = problem?.code;
  return [
    'overloaded',
    'deadline_exceeded',
    'dependency_unavailable',
    'index_not_ready',
    'semantic_not_ready',
  ].includes(code)
    ? label + ' ' + code
    : label;
}
