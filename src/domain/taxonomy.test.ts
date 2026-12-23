import { describe, expect, it } from "vitest";
import { CATEGORIES, cleanLink, externalLabel, externalLinks, isUrgent, isWebLink, needsCustTicket, PRIORITIES, priorityLabel, priorityRank, ticketLabel } from "./schema";
import { blankTicket, createTicket, freshStore, updateTicket } from "./store";

describe("taxonomy: priority is not type", () => {
  it("starts a new ask with no priority and no type: nobody has chosen yet", () => {
    const t = blankTicket();
    expect(t.priority).toBeNull();
    expect(t.type).toBeNull();
    expect(priorityLabel(t.priority)).toBe("Unclassified");
  });

  it("offers four things to pick, bug fix above critical; unset is not one of them", () => {
    expect(PRIORITIES).toEqual(["Bug fix", "Critical", "Should", "Nice-to-have"]);
    expect(priorityRank("Bug fix")).toBeLessThan(priorityRank("Critical"));
    expect(priorityRank("Critical")).toBeLessThan(priorityRank("Nice-to-have"));
    expect(priorityRank(null)).toBeGreaterThan(priorityRank("Nice-to-have"));
    expect(PRIORITIES.filter(isUrgent)).toEqual(["Bug fix", "Critical"]);
  });

  it("keeps the two axes apart — no category is a priority", () => {
    expect(CATEGORIES).toEqual(["Front-end", "Back-end", "Driver", "Server", "Hardware"]);
    for (const c of CATEGORIES) expect(PRIORITIES as readonly string[]).not.toContain(c);
  });
});

describe("a ticket's name", () => {
  const cust = "https://partnerco.atlassian.net/servicedesk/customer/portal/1/CUST-9001";
  it("is its CUST key once it has a Revel ticket, whatever its app id", () => {
    expect(ticketLabel({ id: 17, externalUrl: cust })).toBe("CUST-9001");
    expect(ticketLabel({ id: 17, externalUrl: `${cust}/` })).toBe("CUST-9001");
    expect(needsCustTicket({ externalUrl: cust })).toBe(false);
  });

  it("is TKT-## while no Revel ticket exists, which means one still needs filing", () => {
    expect(ticketLabel({ id: 90, externalUrl: null })).toBe("TKT-90");
    expect(ticketLabel({ id: 5, externalUrl: "https://example.com/wiki/page" })).toBe("TKT-05");
    expect(needsCustTicket({ externalUrl: null })).toBe(true);
    expect(needsCustTicket({ externalUrl: "https://example.com/wiki/page" })).toBe(true);
  });
});

describe("a pasted link", () => {
  const cust = "https://partnerco.atlassian.net/servicedesk/customer/portal/1/CUST-9002";
  // As copied from a Revel notification in Outlook: Safe Links around a tracked link.
  const pasted = "https://gov01.safelinks.protection.office365.us/?url=https%3A%2F%2Fpartnerco.atlassian.net%2Fservicedesk%2Fcustomer%2Fportal%2F1%2FCUST-9002%3Fsda_source%3Dnotification-email&data=05%7C02%7Cx&sdata=abc&reserved=0";

  it("is unwrapped from Outlook Safe Links and cut at the CUST key", () => {
    expect(cleanLink(pasted)).toBe(cust);
    expect(cleanLink(`${cust}?sda_source=notification-email`)).toBe(cust);
    expect(cleanLink(`  ${cust}/  `)).toBe(cust);
    expect(cleanLink(pasted.replace("gov01.safelinks.protection.office365.us", "nam02.safelinks.protection.outlook.com"))).toBe(cust);
  });

  it("names the ticket by its CUST key, even if stored as pasted", () => {
    expect(ticketLabel({ id: 40, externalUrl: pasted })).toBe("CUST-9002");
    expect(externalLabel(pasted)).toBe("CUST-9002");
    expect(needsCustTicket({ externalUrl: pasted })).toBe(false);
  });

  it("is stored clean, whether the ticket is created or edited", () => {
    const s = createTicket(freshStore(), { ...blankTicket(), name: "x", externalUrl: pasted });
    const id = s.nextTicketId - 1;
    expect(s.tickets.find((t) => t.id === id)!.externalUrl).toBe(cust);
    const e = updateTicket(s, 1, { externalUrl: pasted });
    expect(e.tickets.find((t) => t.id === 1)!.externalUrl).toBe(cust);
    expect(updateTicket(s, 1, { externalUrl: "  " }).tickets.find((t) => t.id === 1)!.externalUrl).toBeNull();
  });

  it("leaves other links and plain text as they are", () => {
    expect(cleanLink("https://partnerco.atlassian.net/browse/PX-118")).toBe("https://partnerco.atlassian.net/browse/PX-118");
    expect(cleanLink("see Sam")).toBe("see Sam");
    expect(cleanLink("")).toBeNull();
  });
});

describe("several links on one ticket", () => {
  const portal = "https://partnerco.atlassian.net/servicedesk/customer/portal/1/";
  const own = `${portal}CUST-9003`;

  it("keeps one per line, its own first, each cleaned, without repeats", () => {
    const pasted = `${own}\n  ${portal}CUST-9004?sda_source=notification-email ,${portal}CUST-9005\n\n${own}/`;
    expect(cleanLink(pasted)).toBe(`${own}\n${portal}CUST-9004\n${portal}CUST-9005`);
    expect(externalLinks(pasted).map(externalLabel)).toEqual(["CUST-9003", "CUST-9004", "CUST-9005"]);
  });

  it("is named by its own link, the first", () => {
    const url = `${own}\n${portal}CUST-9004`;
    expect(ticketLabel({ id: 77, externalUrl: url })).toBe("CUST-9003");
    expect(externalLabel(url)).toBe("CUST-9003");
    expect(needsCustTicket({ externalUrl: url })).toBe(false);
    // A first link that is not a Revel ticket still means none has been filed for it.
    expect(ticketLabel({ id: 5, externalUrl: `https://example.com/wiki\n${portal}CUST-9004` })).toBe("TKT-05");
  });

  it("has no links when blank", () => {
    expect(externalLinks(null)).toEqual([]);
    expect(externalLinks(" \n ")).toEqual([]);
  });

  it("splits links pasted on one line, but not plain text", () => {
    expect(externalLinks(`${own} ${portal}CUST-9004, ${portal}CUST-9005`).map(externalLabel)).toEqual(["CUST-9003", "CUST-9004", "CUST-9005"]);
    expect(cleanLink("ask Sam, then file it")).toBe("ask Sam, then file it");
  });
});

describe("only a portal or issue link names a ticket", () => {
  it("leaves another site's link whole, and the ticket still needing one filed", () => {
    const url = "https://example.com/issues/CUST-9001?view=details";
    expect(cleanLink(url)).toBe(url);
    expect(ticketLabel({ id: 5, externalUrl: url })).toBe("TKT-05");
    expect(needsCustTicket({ externalUrl: url })).toBe(true);
    expect(ticketLabel({ id: 5, externalUrl: "https://partnerco.atlassian.net/browse/CUST-9001?x=1" })).toBe("CUST-9001");
  });
});

describe("what may be followed", () => {
  it("is a web address only", () => {
    expect(isWebLink("https://example.com")).toBe(true);
    expect(isWebLink("javascript:alert(1)")).toBe(false);
    expect(isWebLink("see Sam")).toBe(false);
  });
});
