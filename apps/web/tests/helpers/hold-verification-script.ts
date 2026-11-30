/** The fixture supplies the vendor API and dispatches its load or error event explicitly. */
export function holdVerificationScript(head: HTMLHeadElement) {
  const append = head.appendChild.bind(head);
  head.appendChild = <T extends Node>(node: T): T => {
    if (node instanceof HTMLScriptElement && node.src && new URL(node.src).origin === 'https://turnstile.test') {
      node.type = 'application/x-test-turnstile';
    }
    return append(node);
  };
}
