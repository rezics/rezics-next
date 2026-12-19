export function WebLinks() {
  return (
    <div className="stack">
      <p>
        <a
          target="_blank"
          rel="noreferrer"
          href="https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data"
        >
          ChatGPT export
        </a>{' '}
        — open Settings → Data controls → Export data. Choose the downloaded ZIP or the conversations JSON files
        together.
      </p>
      <p>
        <a target="_blank" rel="noreferrer" href="https://support.google.com/gemini/answer/16920332?hl=en">
          Gemini export
        </a>{' '}
        — in{' '}
        <a target="_blank" rel="noreferrer" href="https://takeout.google.com/">
          Google Takeout
        </a>
        , deselect all. Choose My Activity → All activity data included → Gemini Apps. The separate Gemini category
        contains Gems.
      </p>
      <p>
        You can also paste an exchange or open a REZICS, Claude, DeepSeek, Grok, Telegram, Discord or Codex conversation
        file. No private sharing link is needed.
      </p>
    </div>
  );
}
