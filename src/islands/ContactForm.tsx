import { useRef, useState, type ChangeEvent, type SyntheticEvent } from 'react'
import { support, site } from '../content'

type Field = 'name' | 'email' | 'message'
type Errors = Partial<Record<Field, string>>
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const f = support.contact.form

/**
 * Contact form for a static host: submitting composes a pre-filled email
 * to the team inbox and hands it to the visitor's mail app. Works on any
 * host with no backend. To deliver straight to an inbox instead, POST the
 * same fields to a form service (Formspree, Netlify Forms) in onSubmit.
 * Only rendered when site.contactEmail is set.
 */
export default function ContactForm({ email }: { email: string }) {
  const [values, setValues] = useState({ name: '', email: '', org: '', topic: f.topics[0], message: '' })
  const [errors, setErrors] = useState<Errors>({})
  const [sent, setSent] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const set = (k: keyof typeof values) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }))
    if (k in errors) setErrors((prev) => ({ ...prev, [k]: undefined }))
  }

  const validate = (): Errors => {
    const e: Errors = {}
    if (!values.name.trim()) e.name = f.errors.name
    if (!values.email.trim()) e.email = f.errors.email
    else if (!EMAIL_RE.test(values.email.trim())) e.email = f.errors.emailFormat
    if (!values.message.trim()) e.message = f.errors.message
    return e
  }

  const onSubmit = (ev: SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    const first = (['name', 'email', 'message'] as const).find((k) => e[k])
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      return
    }
    const subject = `${values.topic}: ${values.name}${values.org ? ` (${values.org})` : ''}`
    const body = [`Name: ${values.name}`, `Email: ${values.email}`, values.org ? `Organization: ${values.org}` : null, '', values.message]
      .filter((l) => l !== null)
      .join('\n')
    window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    setSent(true)
  }

  if (sent) {
    return (
      <div role="status" className="cf-sent">
        <p className="cf-sent-title">{f.sentTitle}</p>
        <p className="cf-sent-body">
          {f.sentBody} <a href={`mailto:${email}`}>{email}</a>.
        </p>
        <button type="button" className="btn btn-plate" onClick={() => setSent(false)}>
          {f.again}
        </button>
      </div>
    )
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="cf" aria-describedby="cf-intro">
      <p id="cf-intro" className="cf-intro">
        {f.intro}
      </p>
      <div className="cf-row">
        <Input name="name" label={f.name} value={values.name} onChange={set('name')} error={errors.name} autoComplete="name" required />
        <Input name="email" type="email" label={f.email} value={values.email} onChange={set('email')} error={errors.email} autoComplete="email" required />
      </div>
      <Input name="org" label={f.org} value={values.org} onChange={set('org')} autoComplete="organization" />
      <div className="cf-field">
        <label htmlFor="cf-topic">{f.topic}</label>
        <select id="cf-topic" name="topic" value={values.topic} onChange={set('topic')}>
          {f.topics.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <div className="cf-field">
        <label htmlFor="cf-message">
          {f.message} <span aria-hidden="true">*</span>
        </label>
        <textarea
          id="cf-message"
          name="message"
          rows={5}
          value={values.message}
          onChange={set('message')}
          aria-invalid={!!errors.message}
          aria-describedby={errors.message ? 'cf-message-err' : undefined}
          required
        />
        {errors.message && (
          <p id="cf-message-err" className="cf-err" role="alert">
            {errors.message}
          </p>
        )}
      </div>
      <button type="submit" className="btn btn-glow cf-submit">
        {f.submit}
      </button>
      <p className="cf-direct">
        {site.name}: <a href={`mailto:${email}`}>{email}</a>
      </p>
    </form>
  )
}

function Input({
  name,
  label,
  value,
  onChange,
  error,
  type = 'text',
  required,
  autoComplete,
}: {
  name: string
  label: string
  value: string
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
  error?: string
  type?: string
  required?: boolean
  autoComplete?: string
}) {
  const id = `cf-${name}`
  return (
    <div className="cf-field">
      <label htmlFor={id}>
        {label} {required && <span aria-hidden="true">*</span>}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        required={required}
      />
      {error && (
        <p id={`${id}-err`} className="cf-err" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
