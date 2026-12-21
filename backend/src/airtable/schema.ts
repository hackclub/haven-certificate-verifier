// Where the trusted organizer data lives in the Haven Airtable base.
// If a table or field is renamed in Airtable, change it here.
//
// Someone is a trusted organizer if either:
//   1. their Users record has "Is Trusted Organizer" ticked (event PoCs and
//      anyone flagged by hand), or
//   2. they organized a qualifying event: an Active event whose PoC is a
//      trusted organizer. Every organizer of those events got a certificate.
//      "Organizer" means an Attendees row with Role = Organizer that isn't soft
//      deleted, the same rule as the Organizers field on Events.

export const USERS = {
  table: "tbldXPRdqNRedSOqC", // Users
  firstName: "First Name",
  lastName: "Last Name",
  isTrusted: "Is Trusted Organizer", // checkbox
  isTest: "_Is Test", // checkbox, test accounts
} as const;

export const ATTENDEES = {
  table: "tblFV1bwpg8vheHHv", // Attendees: one row per person per event
  firstName: "First Name", // lookup from Users
  lastName: "Last Name", // lookup from Users
  role: "Role", // single select: Participant / Organizer / Volunteer
  organizerRole: "Organizer",
  softDeleted: "Soft Deleted", // checkbox
  event: "Event", // link to Events
  eventStatus: "_Event Status", // lookup of Events.Status
} as const;

export const EVENTS = {
  table: "tbl0BQWphHe0gWEIp", // Events
  status: "Status", // single select: On Hold / Active / Cancelled
  activeStatus: "Active",
  pocIsTrusted: "POC Is Trusted Organizer", // lookup of the PoC's checkbox
} as const;
