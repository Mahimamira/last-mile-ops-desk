package desk.tests;

import desk.base.BaseTest;
import desk.pages.SidebarNav;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertTrue;

/** Every sidebar link opens the right page: URL, header title and highlighted link. Data-driven (8 links). */
public class NavigationTest extends BaseTest {

    @DataProvider(name = "sidebarLinks")
    public Object[][] sidebarLinks() {
        return new Object[][]{
                // link test id suffix, expected path, expected header title
                {"overview", "/", "Overview"},
                {"queue", "/queue", "Work queue"},
                {"orders", "/orders", "Orders"},
                {"upload", "/upload", "Seller file upload"},
                {"documents", "/documents", "Invoice check (OCR)"},
                {"reconciliation", "/reconciliation", "COD reconciliation"},
                {"insights", "/insights", "Insights (2025)"},
                {"reports", "/reports", "Reports & audit"},
        };
    }

    @Test(dataProvider = "sidebarLinks", description = "Clicking a sidebar link opens that page with the right title")
    public void sidebarLinkOpensRightPage(String link, String expectedPath, String expectedTitle) {
        // Start somewhere else, so every click really navigates.
        driver.get(url(link.equals("overview") ? "/reports" : "/"));
        SidebarNav nav = new SidebarNav(driver);

        nav.clickLink(link);

        assertEquals(nav.waitForPageTitle(expectedTitle), expectedTitle, "Header title");
        assertEquals(nav.currentPath(), expectedPath, "URL path");
        assertTrue(nav.isActive(link), "The clicked link should be highlighted as the current page");
    }
}
