import { test, expect, createLocalTestUser, signIn } from "../fixtures/authenticated";

test("keyboard confirmation restores focus and validation announces the correct field",async({page,baseURL})=>{
 const response=await page.request.post("/api/v1/projects",{headers:{origin:baseURL!},data:{name:"Accessible project"}});expect(response.status()).toBe(201);
 const {id}=(await response.json()).data; await page.goto("/projects");
 const remove=page.getByRole("button",{name:"Delete project",exact:true}); await remove.focus();await page.keyboard.press("Enter");
 const dialog=page.getByRole("alertdialog"); await expect(dialog.getByRole("button",{name:"Cancel"})).toBeFocused();
 await page.keyboard.press("Escape");await expect(dialog).not.toBeVisible();await expect(remove).toBeFocused();
 await page.goto(`/projects/${id}`); await page.getByRole("button",{name:"Add capture"}).click();
 const input=page.getByRole("textbox",{name:"Capture text"}); await expect(input).toBeFocused();await expect(input).toHaveAttribute("aria-invalid","true");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

test("switching accounts removes the previous owner's Project and Capture",async({page,baseURL})=>{
 const project=await page.request.post("/api/v1/projects",{headers:{origin:baseURL!},data:{name:"Private account A"}});expect(project.status()).toBe(201);
 const {id}=(await project.json()).data;
 const capture=await page.request.post(`/api/v1/projects/${id}/captures`,{headers:{origin:baseURL!,"Idempotency-Key":crypto.randomUUID()},data:{rawText:"Private account A wording"}});expect(capture.status()).toBe(201);
 const other=await createLocalTestUser(page.request);
 await page.goto(`/projects/${id}`);await page.getByRole("tab",{name:"Capture History"}).click();await expect(page.getByText("Private account A wording",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Sign out",exact:true}).click();await expect(page).toHaveURL(/\/login$/);
 await signIn(page,other);await expect(page.getByText("Private account A",{exact:true})).toHaveCount(0);
 await page.goto(`/projects/${id}`);await expect(page.getByRole("main").getByRole("alert")).toContainText("Project not found");await expect(page.getByText("Private account A wording",{exact:true})).toHaveCount(0);
});
