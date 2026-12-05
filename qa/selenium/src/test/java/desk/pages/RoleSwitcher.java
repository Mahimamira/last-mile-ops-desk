package desk.pages;

import org.openqa.selenium.WebDriver;

/**
 * The "Act as" menu at the bottom of the sidebar. The desk has two roles: the agent (maker, Mahima R)
 * and the team lead (checker, Divya N). The choice is kept in a cookie that the API also reads.
 */
public class RoleSwitcher extends BasePage {

    public static final String AGENT = "Mahima R";
    public static final String CHECKER = "Divya N (Team Lead)";

    public RoleSwitcher(WebDriver driver) {
        super(driver);
    }

    public String currentActor() {
        return text(testId("current-actor"));
    }

    public RoleSwitcher switchToChecker() {
        return switchTo("role-checker", CHECKER);
    }

    public RoleSwitcher switchToAgent() {
        return switchTo("role-agent", AGENT);
    }

    private RoleSwitcher switchTo(String itemTestId, String expectedName) {
        click(testId("role-switcher"));
        click(testId(itemTestId));
        waitForToast("Now acting as " + expectedName);
        wait.until(d -> currentActor().equals(expectedName));
        return this;
    }
}
