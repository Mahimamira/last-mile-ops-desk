package desk.tests;

import desk.base.BaseTest;
import desk.pages.QueuePage;
import desk.pages.QueuePage.TicketRow;
import desk.pages.RoleSwitcher;
import desk.pages.TicketSheet;
import org.testng.SkipException;
import org.testng.annotations.Test;

import java.util.List;
import java.util.Set;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertFalse;
import static org.testng.Assert.assertTrue;

/**
 * Ticket life cycle and its business rules (web/src/lib/tickets.ts):
 * start Open -> In progress; resolve needs a reason and a note of at least 10 characters;
 * tickets worth Rs 10,000 or more go to "Pending approval" and only the checker can approve them.
 *
 * <p>Each test picks its own ticket by reading the table, so no ticket id is hard-coded.
 * The table shows whole rupees (rounded), so "low" means at most Rs 9,999 and "high" at least Rs 10,001.</p>
 */
public class TicketLifecycleTest extends BaseTest {

    private static final String ME = RoleSwitcher.AGENT;
    private static final String GOOD_NOTE = "Called the courier hub, parcel re-attempted and delivered today.";

    private TicketRow pick(QueuePage queue, String tab, String what, java.util.function.Predicate<TicketRow> rule) {
        return queue.findTicket(tab, rule)
                .orElseThrow(() -> new SkipException("Seed data has no " + what + " ticket right now"));
    }

    @Test(description = "Assign -> Start -> Resolve with reason and note: a ticket under Rs 10,000 ends Resolved")
    public void lowValueTicketFullLifeCycle() {
        QueuePage queue = new QueuePage(driver).open();
        TicketRow ticket = pick(queue, "unassigned", "open unassigned low-value",
                t -> t.status().equals("Open") && t.value() <= 9_999);

        TicketSheet sheet = queue.openTicket(ticket.id());
        assertEquals(sheet.status(), "Open");
        assertEquals(sheet.field("Owner"), "Unassigned");

        sheet.assignToMe(ME);
        assertEquals(sheet.field("Owner"), ME);

        sheet.startWork();
        assertEquals(sheet.status(), "In progress");
        stepScreenshot("1_in_progress");

        String reason = sheet.resolve(GOOD_NOTE);
        sheet.waitForToast("Resolution saved: " + ticket.id());
        assertEquals(sheet.waitForStatus("Resolved"), "Resolved");
        assertEquals(sheet.field("Reason"), reason);
        assertEquals(sheet.field("Note"), GOOD_NOTE);
        assertEquals(sheet.field("Done by"), ME);
        assertFalse(sheet.hasAction("resolve"), "A resolved ticket has no Resolve button");
        List<String> history = sheet.history();
        assertTrue(history.stream().anyMatch(h -> h.contains("assigned")), "History: " + history);
        assertTrue(history.stream().anyMatch(h -> h.contains("started")), "History: " + history);
        assertTrue(history.stream().anyMatch(h -> h.contains("resolved")), "History: " + history);
        stepScreenshot("2_resolved");

        // The ticket has moved to the Resolved tab.
        sheet.close();
        queue.selectTab("resolved");
        queue.table().search(ticket.id());
        queue.table().waitForRowCount(1);
    }

    @Test(description = "Resolving with a 9-character note is rejected with an error toast; status stays In progress")
    public void resolveWithTooShortNoteIsRejected() {
        QueuePage queue = new QueuePage(driver).open();
        TicketRow ticket = pick(queue, "unassigned", "open unassigned low-value",
                t -> t.status().equals("Open") && t.value() <= 9_999);

        TicketSheet sheet = queue.openTicket(ticket.id()).prepareForResolve(ME);
        sheet.resolve("too short"); // 9 characters: one below the minimum of 10

        String toast = sheet.waitForToast("at least 10 characters");
        assertTrue(toast.contains("note must be at least 10 characters"), "Toast: " + toast);
        assertEquals(sheet.status(), "In progress", "Status must not change");
        assertTrue(sheet.isActionFormOpen(), "The form stays open so the note can be fixed");
        assertTrue(sheet.history().stream().noneMatch(h -> h.contains("resolved")), "Nothing was resolved");
    }

    @Test(description = "Maker-checker: agent resolves a Rs 10,000+ ticket -> Pending approval; checker approves -> Resolved")
    public void highValueTicketNeedsCheckerApproval() {
        QueuePage queue = new QueuePage(driver).open();
        TicketRow ticket = pick(queue, "open", "workable high-value",
                t -> t.value() >= 10_001 && Set.of("Open", "Escalated", "In progress").contains(t.status()));

        // 1. The agent (maker) resolves it.
        TicketSheet sheet = queue.openTicket(ticket.id()).prepareForResolve(ME);
        assertTrue(sheet.field("Value").contains("needs team lead approval"), "Value field: " + sheet.field("Value"));
        sheet.resolve(GOOD_NOTE);

        String toast = sheet.waitForToast("Resolution saved: " + ticket.id());
        assertTrue(toast.contains("team lead must approve"), "Toast: " + toast);
        assertEquals(sheet.waitForStatus("Pending approval"), "Pending approval");
        assertFalse(sheet.hasAction("approve"), "The agent must not see an Approve button");
        assertTrue(sheet.approvalNotice().contains("Waiting for the team lead"), sheet.approvalNotice());
        assertEquals(sheet.field("Done by"), ME);
        stepScreenshot("1_pending_approval_as_agent");

        // 2. Switch to the team lead (checker) with the role switcher in the sidebar.
        sheet.close();
        RoleSwitcher role = new RoleSwitcher(driver).switchToChecker();
        assertEquals(role.currentActor(), RoleSwitcher.CHECKER);

        // 3. The checker finds it under "Needs approval" and approves it.
        queue.selectTab("approval");
        sheet = queue.openTicket(ticket.id());
        assertEquals(sheet.status(), "Pending approval");
        assertTrue(sheet.hasAction("approve"), "The checker sees the Approve button");
        stepScreenshot("2_checker_sees_approve");

        sheet.approve();
        sheet.waitForToast("Approved: " + ticket.id());
        assertEquals(sheet.status(), "Resolved");
        assertEquals(sheet.field("Approved by"), RoleSwitcher.CHECKER);
        assertEquals(sheet.field("Done by"), ME, "Maker and checker are different people");
        assertTrue(sheet.history().stream().anyMatch(h -> h.contains("approved")), "History: " + sheet.history());
    }

    @Test(description = "Nobody approves their own work: a checker who resolved a Rs 10,000+ ticket cannot approve it")
    public void checkerCannotApproveOwnResolution() {
        QueuePage queue = new QueuePage(driver).open();
        new RoleSwitcher(driver).switchToChecker();
        TicketRow ticket = pick(queue, "open", "workable high-value",
                t -> t.value() >= 10_001 && Set.of("Open", "Escalated", "In progress").contains(t.status()));

        // The checker does the work herself (checkers may resolve), so she becomes the maker.
        TicketSheet sheet = queue.openTicket(ticket.id()).prepareForResolve(RoleSwitcher.CHECKER);
        sheet.resolve(GOOD_NOTE);
        assertEquals(sheet.waitForStatus("Pending approval"), "Pending approval");
        assertEquals(sheet.field("Done by"), RoleSwitcher.CHECKER);

        // The screen does not offer Approve on her own work and says why (QA-BUG-14).
        // The server also refuses it: Postman TC-API-032.
        assertFalse(sheet.hasAction("approve"), "No Approve button on your own resolution");
        assertTrue(sheet.approvalNotice().contains("Nobody can approve their own resolution"), "Notice: " + sheet.approvalNotice());
        assertEquals(sheet.status(), "Pending approval", "Status must not change");
        assertTrue(sheet.history().stream().noneMatch(h -> h.contains("approved")), "Nothing was approved");
    }
}
