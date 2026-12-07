from playwright.sync_api import sync_playwright
import os, time
B = "http://localhost:3005"
OUT = "design/Pantallas"
os.makedirs(OUT, exist_ok=True)
JS = open("design/dom2svg.js").read()
SIZES = {"Escritorio": {"width": 1280, "height": 900}, "Celular": {"width": 390, "height": 844}}

def save(pg, name, size):
    pg.wait_for_timeout(700)
    svg = pg.evaluate(JS)
    path = f"{OUT}/{size} - {name}.svg"
    open(path, "w").write(svg)
    pg.screenshot(path=path.replace(".svg", ".png").replace("/Pantallas/", "/_preview/"), full_page=True)
    print("saved", os.path.basename(path), f"{len(svg)//1024}KB")

os.makedirs(OUT.replace("Pantallas", "_preview"), exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch()
    for size, vp in SIZES.items():
        ctx = b.new_context(viewport=vp, reduced_motion="reduce")  # final state of animations
        pg = ctx.new_page()
        pg.goto(B + "/"); save(pg, "01 Inicio", size)
        pg.goto(B + "/crear-cuenta"); save(pg, "02 Crear cuenta", size)
        pg.goto(B + "/entrar"); save(pg, "03 Entrar", size)
        pg.fill("input[name=email]", "amanda@example.com"); pg.fill("input[name=password]", "mipassword123")
        pg.get_by_role("button", name="Entrar").click(); pg.wait_for_url("**/lessons", timeout=20000); pg.wait_for_timeout(2000)
        save(pg, "04 Lecciones de hoy", size)
        href = pg.locator("ul a").first.get_attribute("href")
        pg.goto(B + "/connect"); pg.wait_for_timeout(1500); save(pg, "05 Chats", size)
        pg.goto(B + "/dashboard"); pg.wait_for_timeout(1500); save(pg, "06 Mi español", size)
        pg.goto(B + href); pg.get_by_role("button", name="Practicar").wait_for(timeout=30000); save(pg, "07 Lección - inicio", size)
        pg.get_by_role("button", name="Practicar").click(); pg.wait_for_timeout(300); save(pg, "08 Lección - pregunta", size)
        if pg.locator(".bubble-option").count():
            pg.locator(".bubble-option").first.click()
        else:
            pg.fill(".composer input, .composer textarea", "está bien"); pg.get_by_role("button", name="Enviar").click()
        save(pg, "09 Lección - respuesta", size)
        for _ in range(10):
            if pg.get_by_text("Dominio:").count(): break
            if pg.get_by_role("button", name="Siguiente").count(): pg.get_by_role("button", name="Siguiente").click()
            elif pg.get_by_role("button", name="Lo tenía bien").count(): pg.get_by_role("button", name="Lo tenía bien").click()
            pg.wait_for_timeout(200)
            if pg.locator(".bubble-option").count(): pg.locator(".bubble-option").first.click()
            elif pg.locator(".composer input").count(): pg.fill(".composer input", "está bien"); pg.get_by_role("button", name="Enviar").click()
            elif pg.locator(".composer textarea").count(): pg.fill(".composer textarea", "algo así"); pg.get_by_role("button", name="Enviar").click()
        pg.get_by_text("Dominio:").wait_for(timeout=15000); save(pg, "10 Lección - resultado", size)
        ctx.close()
    b.close()
