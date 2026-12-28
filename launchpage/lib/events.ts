/* What is counted on the launch page. Shared by the page and the server. */
export const CLICKS = {
  cta: "Join button in the bar",
  video: "Watch the launch video",
  unfold: "Hold to unfold",
  faq: "A question opened",
  x: "Follow on X",
  portfolio: "Made by Siddharth",
} as const

/* The path to the list, in order. */
export const STEPS = {
  visit: "Visited",
  focus: "Clicked the email box",
  submit: "Sent an email",
  joined: "Joined",
} as const

export type Click = keyof typeof CLICKS
export type Event = Click | keyof typeof STEPS | "refused"

/* The page may report these. "joined" and "refused" are counted by the server alone. */
export const SENT = [...Object.keys(CLICKS), "visit", "focus", "submit"] as unknown as [Event, ...Event[]]
