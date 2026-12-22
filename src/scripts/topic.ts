/** Links with data-topic choose that topic in the contact form on the way there. */
export function initTopics() {
  const panel = document.getElementById('contact')
  if (!panel) return
  document.querySelectorAll<HTMLElement>('a[data-topic]').forEach((a) =>
    a.addEventListener('click', () => {
      panel.dataset.topic = a.dataset.topic
      panel.dispatchEvent(new Event('topic'))
    }),
  )
}
