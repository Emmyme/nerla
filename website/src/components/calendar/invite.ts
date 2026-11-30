import {
  allDayRange,
  deviceTimeZone,
  formatDaySpan,
  formatLongDate,
  formatTime,
  formatTimeRange,
  formatWeekdayLong,
  parseServerDate,
  sameDay,
} from "@/lib/dates"

type InviteEvent = { starts_at: string | null; ends_at: string | null; all_day: boolean }

/** "Tuesday 2 December 2026, 14:00 to 15:00 (Europe/Stockholm)", named with its zone as guests may be elsewhere */
function whenText(event: InviteEvent, timeZone: string): string | null {
  if (event.all_day) {
    const range = allDayRange(event)
    if (!range) return null
    return range.first.getTime() === range.last.getTime()
      ? `${formatWeekdayLong(range.first)} ${formatLongDate(range.first)}, all day`
      : `${formatDaySpan(range.first, range.last)}, all day`
  }
  const start = parseServerDate(event.starts_at)
  if (!start) return null
  const ends = parseServerDate(event.ends_at)
  const end = ends && ends > start ? ends : start
  const times = sameDay(start, end)
    ? `${formatWeekdayLong(start)} ${formatLongDate(start)}, ${formatTimeRange(start, end)}`
    : `${formatLongDate(start)} ${formatTime(start)} to ${formatLongDate(end)} ${formatTime(end)}`
  return `${times} (${timeZone})`
}

/**
 * The email a user sends someone outside the workspace, who joins the video call through the lobby.
 * shortcut: a repeating event's invite names only the occurrence it was sent from, say how it repeats once guests ask for the series
 */
export function meetingInvite(
  event: InviteEvent,
  title: string,
  link: string,
  timeZone = deviceTimeZone(),
): { subject: string; body: string; mailto: string } | null {
  const when = whenText(event, timeZone)
  if (!when) return null
  const subject = `Invitation: ${title}, ${when}`
  const body = [
    "You're invited to a video call.",
    "",
    title,
    when,
    "",
    `Join the call: ${link}`,
    "No account needed. Open the link when the call starts, enter your name, and someone in the call will let you in.",
  ].join("\n")
  return { subject, body, mailto: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` }
}
