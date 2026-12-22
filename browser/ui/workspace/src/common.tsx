import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { X } from "lucide-react"
import { errorText } from "./library"

export function Dialog({ title, children, close, save, label = "Save", danger = false }: {
  title: string
  children: ReactNode
  close: () => void
  save?: (form: FormData) => Promise<unknown>
  label?: string
  danger?: boolean
}) {
  const id = useId()
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>("input, select, .choices button")?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={close}>
      <form onSubmit={async event => {
        event.preventDefault()
        if (!save || busy) return
        const data = new FormData(event.currentTarget)
        setBusy(true)
        try { await save(data); close() }
        catch (e) { setError(errorText(e)); setBusy(false) }
      }}>
        <header className="section-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon" onClick={close} aria-label="Close"><X /></button>
        </header>
        {children}
        {error && <p role="alert">{error}</p>}
        {save && <footer className="actions">
          <button type="button" onClick={close}>Cancel</button>
          <button type="submit" className={danger ? "danger-button" : "primary"} disabled={busy}>{label}</button>
        </footer>}
      </form>
    </dialog>
  )
}

export const field = (data: FormData, name: string) => String(data.get(name) ?? "").trim()
