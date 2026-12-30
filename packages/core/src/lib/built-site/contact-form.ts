// whether a built page has a contact form without a Turnstile site key: the form shows, and the server
// rejects every message sent from it
export const hasKeylessForm = (html: string): boolean =>
	/<form\b[^>]*\sclass="contact-form"[^>]*\sdata-site-key(?:=(?:""|''))?(?=[\s>])/.test(html)
