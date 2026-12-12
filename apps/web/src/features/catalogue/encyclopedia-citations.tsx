import { m } from '../../paraglide/messages.js';
import { readCitationTasks, type CitationReading } from './encyclopedia-citation-actions';
import { EncyclopediaTasks, taskLink, type EncyclopediaSelection } from './encyclopedia-tasks';

export function EncyclopediaCitations(selection: EncyclopediaSelection) {
  const options = { locale: selection.locale };
  return (
    <EncyclopediaTasks<Extract<CitationReading, { state: 'ready' }>>
      selection={selection}
      headingText={m.gapnewcomer_title({}, options)}
      scope={m.gapnewcomer_scope({}, options)}
      action={m.gapnewcomer_check({}, options)}
      guide={{ when: (result) => result.tasks.length > 0, text: m.gapnewcomer_guide({}, options) }}
      read={readCitationTasks}
    >
      {(result) => (
        <>
          <h4 className="font-medium">
            <bdi lang={result.title.lang}>{result.title.text}</bdi>
          </h4>
          {!result.tasks.length ? (
            <p>{m.gapnewcomer_empty({}, options)}</p>
          ) : (
            <>
              <p>
                {m.gapnewcomer_reason({}, options)}{' '}
                {result.permission === 'denied' && m.sources_correction_denied({}, options)}
                {result.permission === 'unavailable' && m.sources_actions_unavailable({}, options)}
              </p>
              <ul className="border-s-2 ps-3">
                {result.tasks.map((task) => (
                  <li key={task.inspect} className="flex flex-wrap items-center gap-x-3">
                    <span className="me-auto">
                      <bdi lang={task.field.lang}>{task.field.text}</bdi>
                      <span className="ms-2 text-xs text-muted-foreground">
                        {m.changes_revision({ revision: task.revision }, options)}
                      </span>
                    </span>
                    <a className={taskLink} href={task.inspect} target="_blank" rel="noopener noreferrer">
                      {m.value_why({}, options)}
                      <span className="sr-only">
                        {' '}
                        {task.field.text} · {m.catalogue_context_new_tab({}, options)}
                      </span>
                    </a>
                    {task.propose && (
                      <a className={taskLink} href={task.propose} target="_blank" rel="noopener noreferrer">
                        {m.correction_title({}, options)}
                        <span className="sr-only">
                          {' '}
                          {task.field.text} · {m.catalogue_context_new_tab({}, options)}
                        </span>
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </EncyclopediaTasks>
  );
}
