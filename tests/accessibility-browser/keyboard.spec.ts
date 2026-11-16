import { test, expect } from "@playwright/test";
const projectId="22222222-2222-4222-8222-222222222222";
test.beforeEach(async({page})=>{
 const session=await(await page.request.get("http://127.0.0.1:3193/session")).json();
 await page.context().addCookies([{...session,url:"http://127.0.0.1:3196",httpOnly:true,sameSite:"Lax"}]);
});
test("skip link and delete confirmation support keyboard focus without deleting",async({page},info)=>{
 let writes=0;
 await page.route("**/api/v1/projects",async route=>{if(route.request().method()!=="GET")writes++; await route.fulfill({json:{data:[{id:projectId,name:"Keyboard project",description:null,createdAt:"2026-11-13T12:00:00Z",updatedAt:"2026-11-13T12:00:00Z"}],nextCursor:null}});});
 await page.goto("/projects"); await expect(page.getByRole("link",{name:"Keyboard project"})).toBeVisible();
 await page.keyboard.press("Tab"); const skip=page.getByRole("link",{name:"Skip to main content"}); await expect(skip).toBeFocused();
 await page.keyboard.press("Enter"); await expect(page.locator("#main-content")).toBeFocused();
 const remove=page.getByRole("button",{name:"Delete project",exact:true}); await remove.focus(); await page.keyboard.press("Enter");
 const dialog=page.getByRole("alertdialog"); const cancel=dialog.getByRole("button",{name:"Cancel"}); await expect(cancel).toBeFocused();
 await page.keyboard.press("Tab"); await expect(dialog.getByRole("button",{name:"Delete project"})).toBeFocused();
 await page.keyboard.press("Tab"); await expect(cancel).toBeFocused();
 await page.keyboard.press("Escape"); await expect(dialog).not.toBeVisible(); await expect(remove).toBeFocused(); expect(writes).toBe(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 await page.screenshot({path:info.outputPath("keyboard.png"),fullPage:true});
});
test("workspace tabs, validation focus and a saved locked Capture work with keyboard input",async({page})=>{
 let saved=false; const original="Original wording stays unchanged.";
 await page.route("**/api/v1/projects**",async route=>{
  const path=new URL(route.request().url()).pathname;
  if(route.request().method()==="POST")saved=true;
  const body=path.endsWith("/captures")?{data:saved?[{id:projectId,projectId,rawText:original,hintMode:"locked",typeHint:"idea",createdAt:"2026-11-13T12:00:00Z"}]:[],nextCursor:null}:path.endsWith("/records")?{data:[],nextCursor:null}:{data:[{id:projectId,name:"Keyboard project",description:null,createdAt:"2026-11-13T12:00:00Z",updatedAt:"2026-11-13T12:00:00Z"}],nextCursor:null};
  await route.fulfill({json:body});
 });
 await page.goto(`/projects/${projectId}`); const records=page.getByRole("tab",{name:"Records",exact:true});
 await records.focus(); await page.keyboard.press("End"); await expect(page.getByRole("tab",{name:"Capture History"})).toBeFocused();
 await page.keyboard.press("Home"); await expect(records).toBeFocused();
 await page.getByRole("button",{name:"Add capture"}).focus(); await page.keyboard.press("Enter");
 const text=page.getByRole("textbox",{name:"Capture text"}); await expect(text).toBeFocused(); await expect(text).toHaveAttribute("aria-invalid","true");
 await text.fill(original); await page.getByRole("radio",{name:"Locked Type"}).check();
 await page.getByRole("button",{name:"Add capture"}).focus(); await page.keyboard.press("Enter");
 await expect(page.getByRole("combobox",{name:"Record type"})).toBeFocused(); await page.getByRole("combobox",{name:"Record type"}).selectOption("idea");
 await page.getByRole("button",{name:"Add capture"}).focus(); await page.keyboard.press("Enter");
 await expect(page.getByRole("status").filter({hasText:"Added to capture history."})).toHaveAttribute("aria-atomic","true");
 await expect(page.getByRole("tabpanel",{name:"Capture History"})).toContainText(original);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});
