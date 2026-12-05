package desk.pages;

import org.openqa.selenium.WebDriver;

/** The left sidebar: one link per page, each with data-testid "nav-&lt;page&gt;". */
public class SidebarNav extends BasePage {

    public SidebarNav(WebDriver driver) {
        super(driver);
    }

    /** @param page "overview", "queue", "orders", "upload", "documents", "reconciliation", "insights" or "reports" */
    public SidebarNav clickLink(String page) {
        click(testId("nav-" + page));
        return this;
    }

    /** Waits for the header title to change to {@code expected} (client-side navigation) and returns it. */
    public String waitForPageTitle(String expected) {
        wait.until(d -> pageTitle().equals(expected));
        return pageTitle();
    }

    public String pageTitle() {
        return text(testId("page-title"));
    }

    /** True when the link for {@code page} is highlighted as the current page. */
    public boolean isActive(String page) {
        return "true".equals(visible(testId("nav-" + page)).getDomAttribute("data-active"));
    }
}
