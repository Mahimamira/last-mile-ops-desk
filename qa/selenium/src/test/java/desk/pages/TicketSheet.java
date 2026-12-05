package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.util.List;

/** The side sheet that opens when a ticket row is clicked: details, history and the action buttons. */
public class TicketSheet extends BasePage {

    private static final By SHEET = testId("ticket-sheet");
    private static final By STATUS = By.cssSelector("[data-testid='ticket-sheet'] [data-slot='sheet-header'] [data-testid='status-badge']");
    private static final By HISTORY_ITEMS = By.cssSelector("[data-testid='ticket-history'] li");

    public TicketSheet(WebDriver driver) {
        super(driver);
    }

    /** Waits until the sheet shows {@code ticketId} and its details have loaded from the API. */
    public TicketSheet waitUntilLoaded(String ticketId) {
        visible(SHEET);
        wait.until(d -> headerText().contains(ticketId) && !title().equals("Loading…") && isPresent(testId("ticket-detail")));
        return this;
    }

    public boolean isOpen() {
        return isPresent(SHEET) && driver.findElement(SHEET).isDisplayed();
    }

    public String headerText() {
        return text(By.cssSelector("[data-testid='ticket-sheet'] [data-slot='sheet-header']"));
    }

    public String title() {
        return text(testId("ticket-title"));
    }

    public String detail() {
        return text(testId("ticket-detail"));
    }

    public String description() {
        return text(By.cssSelector("[data-testid='ticket-sheet'] [data-slot='sheet-description']"));
    }

    public String status() {
        return text(STATUS);
    }

    /** Value of one label/value row in the sheet, e.g. field("Owner"). */
    public String field(String label) {
        return text(By.xpath("//*[@data-testid='ticket-sheet']//dt[normalize-space()=" + xpathLiteral(label) + "]/following-sibling::dd"));
    }

    public List<String> history() {
        return all(HISTORY_ITEMS).stream().map(WebElement::getText).toList();
    }

    public boolean hasAction(String action) {
        return isPresent(testId("action-" + action));
    }

    public TicketSheet assignToMe(String me) {
        click(testId("action-assign"));
        waitForToast("Assigned:");
        wait.until(d -> field("Owner").equals(me));
        return this;
    }

    public TicketSheet startWork() {
        click(testId("action-start"));
        waitForStatus("In progress");
        return this;
    }

    /** Opens the resolve form, picks the first reason code, types the note and submits. Returns the reason picked. */
    public String resolve(String note) {
        click(testId("action-resolve"));
        visible(testId("action-form"));
        String reason = chooseOption(testId("resolution-code"), 0);
        type(testId("action-note"), note);
        click(testId("submit-action"));
        return reason;
    }

    public TicketSheet approve() {
        clickApprove();
        waitForStatus("Resolved");
        return this;
    }

    /** Clicks Approve without expecting success (used for the "cannot approve your own work" rule). */
    public void clickApprove() {
        click(testId("action-approve"));
    }

    public boolean isActionFormOpen() {
        return isPresent(testId("action-form"));
    }

    public String waitForStatus(String expected) {
        wait.until(d -> status().equals(expected));
        return status();
    }

    /** "Waiting for the team lead" notice that the agent sees on a Pending approval ticket. */
    public String approvalNotice() {
        return text(By.cssSelector("[data-testid='ticket-sheet'] [role='alert']"));
    }

    /**
     * Makes the ticket ready to resolve as the agent: take ownership if someone else owns it,
     * then start it if it is Open or Escalated.
     */
    public TicketSheet prepareForResolve(String me) {
        if (hasAction("assign")) assignToMe(me);
        if (hasAction("start")) startWork();
        waitForStatus("In progress");
        return this;
    }

    public void close() {
        pressEscape();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(SHEET));
    }
}
