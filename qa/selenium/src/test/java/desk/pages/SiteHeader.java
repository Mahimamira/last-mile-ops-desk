package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** The top bar on every page: page title, "Run SLA watch" and "Reset demo" (with its confirm dialog). */
public class SiteHeader extends BasePage {

    private static final By DIALOG = By.cssSelector("[role='dialog']");

    public SiteHeader(WebDriver driver) {
        super(driver);
    }

    /** Clicks "Run SLA watch" and returns the text of the success toast. */
    public String runSlaWatch() {
        click(testId("run-sla-watch"));
        return waitForToast("SLA watch ran");
    }

    public SiteHeader openResetDialog() {
        click(testId("reset-demo"));
        visible(DIALOG);
        return this;
    }

    public String dialogText() {
        return text(DIALOG);
    }

    public boolean isDialogOpen() {
        return isPresent(DIALOG) && driver.findElement(DIALOG).isDisplayed();
    }

    public SiteHeader cancelReset() {
        click(By.xpath("//*[@role='dialog']//button[normalize-space()='Cancel']"));
        wait.until(ExpectedConditions.invisibilityOfElementLocated(DIALOG));
        return this;
    }

    /** Confirms the reset and returns the text of the success toast. */
    public String confirmReset() {
        click(testId("confirm-reset"));
        wait.until(ExpectedConditions.invisibilityOfElementLocated(DIALOG));
        return waitForToast("Demo data reset");
    }
}
