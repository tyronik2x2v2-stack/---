import json, re, subprocess, sys, time

def sh(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if r.returncode != 0: print('ERR:', cmd, r.stderr.strip()[:800])
    return r

# 1. патч игры 0.58.0 -> 0.58.1
s = open('minifront-0.58.0.html', encoding='utf-8').read()
REPS = [
 ("APPVER='0.58.0';", "APPVER='0.58.1';"),
 ('class="ver">0.58.0<', 'class="ver">0.58.1<'),
 ("updLatest('MiniFront.zip'),updFile(n)+'?filename=MiniFront.zip');", "updFile(n)+'?filename=MiniFront.zip');"),
 ("const d=updAbs(UPD[kind==='ios'?'ipa':'apk']);",
  "a.push(WEB_URL+n);\n const d=updAbs(UPD[kind==='ios'?'ipa':'apk']);"),
 (r"{n:'APK как \.zip[^}]*updLatest\('MiniFront\.zip'\)[^}]*\},",
  r"{n:'APK с зеркала — если GitHub не отвечает',u:WEB_URL+n},"),
 (r"\{n:'Страница релиза[^}]*'https://github\.com/'\+REL_SLUG\+'[^}]*\}\]\}",
  "{n:'Страница релиза со всеми файлами',u:REL_PAGE}]}"),
 ("const CHANGELOG=[",
  "const CHANGELOG=[\n ['0.58.1','починка скачивания обновления',['Запасная ссылка «APK как .zip» вела на несуществующий файл в релизе и показывала 404 — теперь APK всегда есть в релизе и в виде zip.','В список адресов загрузки добавлено зеркало на GitHub Pages: если у провайдера не открываются файлы релиза, обновление качается с того же домена, с которого открывается веб-версия игры.','Экран «Скачивание не удалось» теперь предлагает APK напрямую, APK с зеркала и страницу релиза.']],"),
]
for old, new in REPS:
    if old.startswith('{n:') or old.startswith('\\{'):
        s2, n = re.subn(old, new, s, count=1)
        assert n == 1, 'regex не совпал: ' + old[:60]
    else:
        c = s.count(old)
        assert c == 1, 'ожидался один вход, найдено %d: %s' % (c, old[:80])
        s2 = s.replace(old, new)
    s = s2
open('minifront-0.58.1.html', 'w', encoding='utf-8').write(s)
open('index.html', 'w', encoding='utf-8').write(s)
print('игра пропатчена:', len(s), 'байт')

# 2. манифест
upd = json.load(open('update.json', encoding='utf-8'))
upd['version'] = '0.58.1'
upd['notes'] = ('0.58.1 — починка скачивания обновления. Запасная ссылка «APK как .zip» больше не отдаёт 404: APK теперь всегда есть в релизе и в виде zip. Добавлено зеркало APK/IPA на GitHub Pages — если у провайдера не открываются файлы релиза, обновление качается с того же домена, с которого открывается веб-версия игры. Экран «Скачивание не удалось» теперь предлагает APK напрямую, APK с зеркала и страницу релиза.')
json.dump(upd, open('update.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('update.json:', upd['version'])

# 3. зеркало файлов релиза в build-yandex.mjs
b = open('tools/build-yandex.mjs', encoding='utf-8').read()
MIRROR = "\n// ---------------------------------------------------------------- 8. зеркало файлов релиза\n// 0.58.1: APK/IPA/zip кладём прямо на сайт — у части провайдеров release-assets.githubusercontent.com\n// не открывается, а github.io уже доступен тем, кто играет в веб-версию игры.\n// Качаем с последнего релиза; если релиза/файла ещё нет — молча пропускаем, чтобы deploy не упал.\ntry {\n  const repo = 'tyronik2x2v2-stack/---';\n  fs.mkdirSync(path.join(ROOT, 'site'), { recursive: true });\n  for (const f of ['MiniFront.apk', 'MiniFront.zip', 'MiniFront.ipa']) {\n    try {\n      const r = await fetch('https://github.com/' + repo + '/releases/latest/download/' + f, { redirect: 'follow' });\n      if (!r.ok) throw new Error('HTTP ' + r.status);\n      const buf = Buffer.from(await r.arrayBuffer());\n      if (buf.length < 100000) throw new Error('слишком мал: ' + buf.length);\n      fs.writeFileSync(path.join(ROOT, 'site', f), buf);\n      log.push('зеркало: ' + f + ' (' + (buf.length / 1048576).toFixed(1) + ' МБ)');\n    } catch (e) { console.log('зеркало: ' + f + ' пропущен (' + e.message + ')'); }\n  }\n} catch (e) { console.log('зеркало недоступно: ' + e.message); }\n"
if re.search(r'// -+ 8\. зеркало файлов релиза', b):
    print('зеркало уже в build-yandex.mjs')
else:
    m = re.search(r'// -+ 7\. запись', b)
    assert m, 'нет маркера «7. запись»'
    b = b[:m.start()] + MIRROR.lstrip('\n') + '\n' + b[m.start():]
    open('tools/build-yandex.mjs', 'w', encoding='utf-8').write(b)
    print('build-yandex.mjs: зеркало добавлено')

# 4. коммит и пуш
sh('git add minifront-0.58.1.html update.json index.html tools/build-yandex.mjs')
sh('git -c user.name="minifront-bot" -c user.email="bot@users.noreply.github.com" commit -m "build: minifront-0.58.1 — починка скачивания обновления (запасной zip, зеркало на Pages)"')
ok = False
for i in range(4):
    sh('git pull --rebase -q origin main')
    r = sh('git push -q origin HEAD:main')
    if r.returncode == 0:
        ok = True; break
    time.sleep(6)
print('pushed:', ok)
if not ok: sys.exit(1)
