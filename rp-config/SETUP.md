# Setup completo — do fork zerado ao servidor RP no ar

Runbook de reprodução do nosso servidor de Skyrim RP (skymp), partindo de um
**fork limpo do repositório oficial** (`skyrim-multiplayer/skymp`). Siga isto do
zero numa máquina limpa e você chega exatamente no ponto em que o projeto está:
build funcionando, cliente conectando, spawn em Riverwood, morte/respawn
sincronizados, gamemode com hot-reload.

Foi uma saga longa pra descobrir tudo isto — aqui está condensado. Este arquivo é
**auto-suficiente**: os patches de código e os arquivos de config estão embutidos
aqui, não dependem de nenhum outro repositório.

---

## 0. O que este guia adiciona por cima do fork oficial

Você vai forkar/clonar o **oficial** (`skyrim-multiplayer/skymp`). Ele **não**
tem duas coisas que a gente descobriu serem necessárias — as duas estão embutidas
neste documento:

1. **Patches do cliente** (Seção 4) — sem eles o cliente conecta mas fica
   "fantasma" (não anda, não morre). Obrigatório aplicar antes de buildar.
2. **Config de RP** (Seção 7) — o `gamemode.js` e o `server-settings.json` com o
   spawn de Riverwood. Copiados pra `build/dist/server` depois de buildar.

Só o repo **skymp** precisa ser buildado. Os outros (launcher, NirnLabUIPlatform,
ied-dev) são pra depois.

---

## 1. Tabela de versões (o que funcionou)

| Tecnologia | Versão exata | Observação |
|---|---|---|
| **Windows** | 11 (23H2/25H2) | Testado no build 26200 |
| **Skyrim Special Edition** | **1.6.1170** (AE, Steam) | Cópia legítima, idealmente vanilla |
| **SKSE64** | **2.2.6** (`skse64_1_6_1170.dll`) | Precisa casar com o runtime do jogo |
| **CrashLogger SSE AE** | 1.24.0 | Diagnóstico de crash |
| **Visual Studio 2022** | Build Tools 17.14+ | Toolset **v143** (MSVC 14.44.x) |
| **Node.js** | 24.18.0 (LTS) | Qualquer LTS 17+ serve |
| **Yarn** | 1.22.22 | `npm i -g yarn` |
| **npm** | 11.16.0 | vem com o Node |
| **Python** | **3.9.13** (64-bit) | A série 3.9.x é exigida pelo build |
| **.NET Framework** | 4.8 (Developer Pack) | SDK 4.6+ exigido |
| **CMake** | 3.19+ | Use o que vem no VS 2022 |

> **Toolset:** builde com **VS 2022 (v143)** — é o caminho oficial e testado. Com
> **VS 2026 (v145)** dá pra fazer, mas exige 3 gambiarras e não vale a pena
> (Apêndice C). **Recomendação: instale o VS 2022 e ignore o VS 2026.**

---

## 2. Máquina de DEV — instalar pré-requisitos

Tudo via `winget` (PowerShell). Rode um por um:

```powershell
# Visual Studio 2022 Build Tools com workload C++ (traz o toolset v143 + CMake)
winget install --id Microsoft.VisualStudio.2022.BuildTools -e --override "--wait --quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"

# .NET Framework 4.8 Developer Pack
winget install --id Microsoft.DotNet.Framework.DeveloperPack_4 -e --silent

# Node.js LTS
winget install --id OpenJS.NodeJS.LTS -e --silent

# Python 3.9 (64-bit)
winget install --id Python.Python.3.9 -e --silent
```

Depois, num **novo** PowerShell (pra pegar o PATH atualizado):

```powershell
npm install --global yarn
node --version    # v24.x
yarn --version    # 1.22.x
python --version  # Python 3.9.x
```

> **Gotcha do PATH:** logo depois de instalar, a sessão atual pode não ter
> node/yarn/python. Abra um shell novo. Se o build reclamar de "yarn não
> reconhecido", é isso.

---

## 3. Clonar o repo (fork do oficial)

```powershell
cd C:\Users\<voce>\projects\skyrim-rp   # ou onde preferir
git clone --recurse-submodules https://github.com/<SEU-FORK-DO-OFICIAL>/skymp.git skymp
cd skymp
```

O único submódulo é o `vcpkg`. Se esquecer o `--recurse-submodules`:
`git submodule update --init`.

---

## 4. Aplicar os patches do cliente (OBRIGATÓRIO, antes de buildar)

Raiz do problema: neste runtime, `sp.Game.getModCount` **não é exposto** como
método (é uma função que o SKSE adiciona, e o SkyrimPlatform só a trata via
`callNative`). Isso quebra o cliente em dois pontos, então precisamos de dois
ajustes (3 mudanças no total, em 7 arquivos de `skymp5-client/src`).

### Jeito fácil: salvar e aplicar como patch

Copie **todo** o bloco abaixo pra um arquivo `rp-patches.diff` na raiz do repo, e
rode `git apply rp-patches.diff`:

```diff
diff --git a/skymp5-client/src/services/services/remoteServer.ts b/skymp5-client/src/services/services/remoteServer.ts
--- a/skymp5-client/src/services/services/remoteServer.ts
+++ b/skymp5-client/src/services/services/remoteServer.ts
@@ -572,9 +572,23 @@ export class RemoteServer extends ClientListener {
           if (!spawnTask.running) {
             spawnTask.running = true;
 
+            const doSpawn = () => {
+            // Game.getModCount/getModName are handled by callNative's special
+            // case (reads TESDataHandler directly). The generated Game class does
+            // not expose them as methods on this runtime, so call them through
+            // callNative. It throws while still at the main menu (no data handler
+            // yet), so retry each tick until the world is loaded.
+            let modCount: number;
+            try {
+              modCount = this.sp.callNative("Game", "getModCount", undefined) as number;
+            } catch (e) {
+              once('tick', doSpawn);
+              return;
+            }
+
             let loadOrder = new Array<string>();
-            for (let i = 0; i < this.sp.Game.getModCount(); ++i) {
-              loadOrder.push(this.sp.Game.getModName(i));
+            for (let i = 0; i < modCount; ++i) {
+              loadOrder.push(this.sp.callNative("Game", "getModName", undefined, i) as string);
             }
 
             logTrace(this, `loading game in world/cell`, msg.transform.worldOrCell.toString(16));
@@ -612,6 +626,8 @@ export class RemoteServer extends ClientListener {
                 applyAppearanceToPlayer(msg.appearance);
               }
             });
+            };
+            doSpawn();
           }
         });
       });
diff --git a/skymp5-client/src/services/services/sweetCameraEnforcementService.ts b/skymp5-client/src/services/services/sweetCameraEnforcementService.ts
--- a/skymp5-client/src/services/services/sweetCameraEnforcementService.ts
+++ b/skymp5-client/src/services/services/sweetCameraEnforcementService.ts
@@ -446,6 +446,9 @@ export class SweetCameraEnforcementService extends ClientListener {
     }
 
     private hasSweetPie(): boolean {
+        if (typeof this.sp.Game.getModCount !== "function") {
+            return false;
+        }
         const modCount = this.sp.Game.getModCount();
         for (let i = 0; i < modCount; ++i) {
             if (this.sp.Game.getModName(i).toLowerCase().includes('sweetpie')) {
diff --git a/skymp5-client/src/services/services/sweetTaffyDynamicPerksService.ts b/skymp5-client/src/services/services/sweetTaffyDynamicPerksService.ts
--- a/skymp5-client/src/services/services/sweetTaffyDynamicPerksService.ts
+++ b/skymp5-client/src/services/services/sweetTaffyDynamicPerksService.ts
@@ -160,6 +160,9 @@ export class SweetTaffyDynamicPerksService extends ClientListener {
   }
 
   private hasSweetPie(): boolean {
+    if (typeof this.sp.Game.getModCount !== "function") {
+      return false;
+    }
     const modCount = this.sp.Game.getModCount();
     for (let i = 0; i < modCount; ++i) {
       if (this.sp.Game.getModName(i).toLowerCase().includes('sweetpie')) {
diff --git a/skymp5-client/src/services/services/sweetTaffyPlayerCombatService.ts b/skymp5-client/src/services/services/sweetTaffyPlayerCombatService.ts
--- a/skymp5-client/src/services/services/sweetTaffyPlayerCombatService.ts
+++ b/skymp5-client/src/services/services/sweetTaffyPlayerCombatService.ts
@@ -340,6 +340,9 @@ export class SweetTaffyPlayerCombatService extends ClientListener {
   };
 
   private hasSweetPie(): boolean {
+    if (typeof this.sp.Game.getModCount !== "function") {
+      return false;
+    }
     const modCount = this.sp.Game.getModCount();
     for (let i = 0; i < modCount; ++i) {
       if (this.sp.Game.getModName(i).toLowerCase().includes('sweetpie')) {
diff --git a/skymp5-client/src/services/services/sweetTaffySkillMenuService.ts b/skymp5-client/src/services/services/sweetTaffySkillMenuService.ts
--- a/skymp5-client/src/services/services/sweetTaffySkillMenuService.ts
+++ b/skymp5-client/src/services/services/sweetTaffySkillMenuService.ts
@@ -32,6 +32,9 @@ export class SweetTaffySkillMenuService extends ClientListener {
     }
 
     private hasSweetPie(): boolean {
+        if (typeof this.sp.Game.getModCount !== "function") {
+            return false;
+        }
         const modCount = this.sp.Game.getModCount();
         for (let i = 0; i < modCount; ++i) {
             if (this.sp.Game.getModName(i).toLowerCase().includes('sweetpie')) {
diff --git a/skymp5-client/src/services/services/sweetTaffyStaticPerksService.ts b/skymp5-client/src/services/services/sweetTaffyStaticPerksService.ts
--- a/skymp5-client/src/services/services/sweetTaffyStaticPerksService.ts
+++ b/skymp5-client/src/services/services/sweetTaffyStaticPerksService.ts
@@ -33,6 +33,9 @@ export class SweetTaffyStaticPerksService extends ClientListener {
     }
 
     private hasSweetPie(): boolean {
+        if (typeof this.sp.Game.getModCount !== "function") {
+            return false;
+        }
         const modCount = this.sp.Game.getModCount();
         for (let i = 0; i < modCount; ++i) {
             if (this.sp.Game.getModName(i).toLowerCase().includes('sweetpie')) {
diff --git a/skymp5-client/src/services/services/deathService.ts b/skymp5-client/src/services/services/deathService.ts
--- a/skymp5-client/src/services/services/deathService.ts
+++ b/skymp5-client/src/services/services/deathService.ts
@@ -9,6 +9,9 @@ export class DeathService extends ClientListener {
   constructor(private sp: Sp, private controller: CombinedController) {
     super();
     controller.once("update", () => this.onceUpdate());
+    // Re-apply deferred kill after every game load: loading a save resets it,
+    // and the spawn/respawn flow loads saves via LoadGameService.
+    controller.emitter.on("gameLoad", () => this.onceUpdate());
     controller.emitter.on("applyDeathStateEvent", (e) => this.onApplyDeathState(e));
     this.hookDisableKillMoves();
     this.hookDisableStagger();
@@ -21,7 +24,15 @@ export class DeathService extends ClientListener {
 
   private onceUpdate() {
     const player = this.sp.Game.getPlayer();
-    player?.startDeferredKill();
+    if (!player) {
+      // Player not ready yet (e.g. still at the main menu) — retry each update
+      // until it exists. Without this, deferred kill is silently skipped and
+      // the player can die locally (vanilla death + save reload), which kicks
+      // the client into single-player mode.
+      this.controller.once("update", () => this.onceUpdate());
+      return;
+    }
+    player.startDeferredKill();
   }
 
   private onApplyDeathState(e: ApplyDeathStateEvent) {
```

**O que cada patch faz:**
- **remoteServer.ts + os 5 `sweet*Service.ts`** — evitam que o `getModCount`
  ausente derrube a inicialização (o que impedia a conexão) e fazem o spawn usar
  `callNative`. Sem isto, o cliente nunca conecta.
- **deathService.ts** — re-arma o `startDeferredKill` até o player existir e a
  cada `gameLoad`; sem isto o player morre "à moda vanilla", o jogo recarrega o
  save e o cliente cai pro modo single-player, fechando a conexão.

> Se o `git apply` reclamar de contexto (line numbers diferentes por causa de
> updates do oficial), aplique à mão: a mudança dos 5 `sweet*Service.ts` é
> idêntica — só inserir o `if (typeof this.sp.Game.getModCount !== "function") return false;`
> como primeira linha de cada `hasSweetPie()`.

---

## 5. Configurar e buildar (Developer PowerShell do VS 2022)

Abra o atalho **"Developer PowerShell for VS 2022"** no menu Iniciar (é o caminho
sem dor — já tem o `cl.exe` no PATH). Dentro da pasta `skymp`:

```powershell
.\vcpkg\bootstrap-vcpkg.bat
mkdir build
cd build
cmake .. -G "Visual Studio 17 2022" -A x64
cmake --build . --config Release
```

- **Sem Skyrim nesta máquina?** É suportado — não passe `-DSKYRIM_DIR` (alguns
  testes são pulados). Foi como buildamos.
- Com Skyrim aqui, pode passar
  `-DSKYRIM_DIR="C:/Program Files (x86)/Steam/steamapps/common/Skyrim Special Edition"`.
- O configure baixa/compila ~60 dependências via vcpkg — **~20-30 min na primeira
  vez**; as próximas usam cache.

Artefatos saem em `build\dist\`: `server\`, `client\Data\`, `papyrus-vm\`.

---

## 6. Servidor — arquivos master (.esm)

Copie os 5 masters do Skyrim pra pasta `data` do servidor:

```powershell
$SK = "C:\Program Files (x86)\Steam\steamapps\common\Skyrim Special Edition\Data"
$DST = "build\dist\server\data"
copy "$SK\Skyrim.esm" $DST /Y ; copy "$SK\Update.esm" $DST /Y ; copy "$SK\Dawnguard.esm" $DST /Y ; copy "$SK\HearthFires.esm" $DST /Y ; copy "$SK\Dragonborn.esm" $DST /Y
```

---

## 7. Config de RP — gamemode.js + server-settings.json

A pasta `build\dist\server\` é **apagada num rebuild limpo**, então guarde estes
dois arquivos versionados fora dela e copie de volta após cada build. Cole o
conteúdo abaixo por cima dos arquivos gerados em `build\dist\server\`.

### `build\dist\server\server-settings.json`

O spawn de Riverwood está aqui (`startPoints`). `0x3c` = worldspace Tamriel;
`[21941, -44792]` = marcador de Riverwood; o chão ali é Z ≈ -119, usamos **-90**
de margem. **Só afeta personagens NOVOS**; não tem hot-reload (mudou, reinicie o
servidor).

```json
{
  "dataDir": "data",
  "loadOrder": ["Skyrim.esm", "Update.esm", "Dawnguard.esm", "HearthFires.esm", "Dragonborn.esm"],
  "master": "",
  "maxPlayers": 100,
  "name": "My Server",
  "npcEnabled": false,
  "npcSettings": {},
  "offlineMode": true,
  "port": 7777,
  "startPoints": [
    { "pos": [21941, -44792, -90], "worldOrCell": "0x3c", "angleZ": 0 }
  ]
}
```

### `build\dist\server\gamemode.js`

Lógica de servidor (global `mp`). Tem hot-reload (salvou, recarregou, sem
reiniciar). Eventos são registrados por atribuição direta: `mp.onDeath = fn`
(NÃO `mp.on("onDeath", fn)`). Este tem o contador de morte persistente + um
capturador `[STARTPOINT]` que loga a posição do jogador (útil pra achar novos
pontos de spawn; remova depois pra limpar o console).

```js
console.log("=== Gamemode Skyrim RP carregado! ===");

// Propriedade persistente (salva no banco automaticamente)
mp.makeProperty("deathCount", {
  isVisibleByOwner: true, isVisibleByNeighbors: false, updateOwner: "", updateNeighbor: ""
});

mp["onDeath"] = (...args) => {
  const actorId = args[0];
  if (typeof actorId === "number") {
    const mortes = (mp.get(actorId, "deathCount") ?? 0) + 1;
    mp.set(actorId, "deathCount", mortes);
    console.log(`[MORTE] ator ${actorId.toString(16)} — total: ${mortes}`);
  }
};
mp["onRespawn"] = (...args) => console.log("[RESPAWN]", JSON.stringify(args));

// Capturador de startPoint: pega o ator do 1o usuário conectado e loga posição
function getConnectedActor() {
  for (let uid = 1; uid <= 32; uid++) {
    try { const a = mp.getUserActor(uid); if (a && a !== 0) return a; } catch (e) {}
  }
  return 0;
}
if (globalThis.__rpCapInterval) clearInterval(globalThis.__rpCapInterval);
globalThis.__rpCapInterval = setInterval(() => {
  try {
    const actor = getConnectedActor(); if (!actor) return;
    const pos = mp.getActorPos(actor), angle = mp.get(actor, "angle"), woc = mp.getActorCellOrWorld(actor);
    if (!Array.isArray(pos) || !Array.isArray(angle)) return;
    const r = (n) => Math.round(n * 100) / 100;
    const sp = { pos: [r(pos[0]), r(pos[1]), r(pos[2])], worldOrCell: "0x" + (woc >>> 0).toString(16), angleZ: r(angle[2]) };
    const key = JSON.stringify(sp);
    if (key !== globalThis.__rpCapLast) { globalThis.__rpCapLast = key; console.log("[STARTPOINT] " + key); }
  } catch (e) {}
}, 1000);
```

> **Capturar novos spawns:** ande até o ponto (a pé!) e leia o `[STARTPOINT]` no
> log. **NUNCA use `coc`/teleporte de console** — crasha o skymp
> (`EXCEPTION_ACCESS_VIOLATION` em MovementControllerNPC). Pra achar o Z de um
> ponto novo, use o truque "nasce alto e cai": set Z alto (ex: 8000) no
> startPoint, entre, caia, e leia o Z onde pousou. Personagem novo por profileId
> (Seção 9.7); pra resetar, apague `build\dist\server\world\changeForms\*.json`.

Rodar: duplo-clique em `build\dist\server\launch_server.bat`. Escuta em UDP 7777.
No boot deve aparecer `=== Gamemode ... carregado! ===`.

---

## 8. Máquina do JOGADOR (cliente) — a parte que mais deu dor

Vale pra todos os jogadores, cada um na própria máquina.

### 8.1 Skyrim SE 1.6.1170
Instale pela Steam. Confirme:
`(Get-Item "...\Skyrim Special Edition\SkyrimSE.exe").VersionInfo.FileVersion` → `1.6.1170.0`.
> Não faça downgrade pra 1.6.640 — a gente tentou e foi beco sem saída (o crash
> era build sujo, não versão).

### 8.2 SKSE64 2.2.6 — INSTALE COMPLETO (o erro nº 1)
Baixe o **SKSE64 build 2.2.6** (Anniversary Edition, runtime 1.6.1170) de
`https://skse.silverlock.org/`.

**Copie a pasta `Data` INTEIRA do SKSE pra dentro do `Data` do Skyrim** — não só
o loader/dll. O pacote tem ~62 `.pex` em `Data/Scripts/` (`Actor.pex`,
`Form.pex`, `ObjectReference.pex`, etc.) que o SkyrimPlatform **exige como
arquivos soltos**. Sem eles, o "coração" Papyrus nunca liga, o evento `update`
nunca dispara, e o cliente conecta mas fica fantasma. Foi o bug mais difícil da
noite.
- `skse64_loader.exe` → raiz do Skyrim (junto do `SkyrimSE.exe`)
- `skse64_1_6_1170.dll` → raiz do Skyrim
- **`Data\` inteiro** (com `Scripts\*.pex`) → `Data\` do Skyrim

### 8.3 CrashLogger SSE AE 1.24.0
De `github.com/alandtse/CrashLoggerSSE/releases`, copie `CrashLogger.dll` e
`msdia140.dll` pra `Data\SKSE\Plugins\`. Logs em
`Documents\My Games\Skyrim Special Edition\SKSE\crash-*.log`.

### 8.4 Deploy do cliente skymp
Copie **todo** o `build\dist\client\Data\` pra dentro do `Data\` do Skyrim:
```powershell
robocopy "<build>\dist\client\Data" "C:\Program Files (x86)\Steam\steamapps\common\Skyrim Special Edition\Data" /E
```
Confirme em `Data\SKSE\Plugins\`: `SkyrimPlatform.dll` e `MpClientPlugin.dll`.

### 8.5 Criar a pasta PluginsDev (senão crasha na inicialização)
```powershell
mkdir "C:\Program Files (x86)\Steam\steamapps\common\Skyrim Special Edition\Data\Platform\PluginsDev"
```
O SP monitora `Plugins;PluginsDev` e só tolera "path not found" (cód. 3), não
"file not found" (cód. 2). Criar a pasta vazia resolve o erro fatal.

### 8.6 DESLIGAR o Smart App Control (Windows 11)
O SAC bloqueia DLLs não-assinadas — inclusive o `MpClientPlugin.dll` compilado
(sintoma: `Unable to load MpClientPlugin, error code 4551`). Desligue em:
**Segurança do Windows → Controle de aplicativos e navegador → Configurações do
Controle Inteligente de Aplicativos → Desativado**.
> Em Win11 recente (update abr/2026+) o toggle é reversível. Defender +
> SmartScreen continuam ativos.

### 8.7 Apontar o cliente pro servidor
Edite `Data\Platform\Plugins\skymp5-client-settings.txt`:
```json
{ "gameData": { "profileId": 1 }, "server-ip": "127.0.0.1", "server-port": 7777 }
```
- `server-ip`: `127.0.0.1` local; pra jogar com o amigo, o **IP do Hamachi** da
  máquina do servidor.
- `profileId`: cada número = um personagem persistente. Profile novo → cria
  personagem (RaceMenu). Reconexão → carrega o mesmo.

---

## 9. Primeiro teste
1. Suba o **servidor** (`launch_server.bat`) — deixe a janela aberta.
2. Abra o jogo pelo **`skse64_loader.exe`** (NÃO pela Steam nem pelo `SkyrimSE.exe`).
3. Você **entra conectado**. NÃO clique "New" no menu (dispara a intro vanilla e
   buga). O skymp te spawna sozinho.
4. Profile novo → RaceMenu → cria → nasce em Riverwood.
5. No console do servidor: `Creating character` / `logged as` e `[STARTPOINT]`.

---

## Apêndice A — Troubleshooting (sintoma → causa)

| Sintoma | Causa / solução |
|---|---|
| Build: "yarn não é reconhecido" | PATH não recarregado. Abra shell novo. |
| Build: vcpkg "Unable to find a valid Visual Studio instance" | Você está no VS 2026. Use VS 2022 (v143). |
| Jogo abre e fecha na hora, sem aviso | SKSE incompleto/versão errada. Runtime 1.6.1170 + SKSE 2.2.6 completo. |
| "Couldn't find skse64_steam_loader.dll" | Misturou versões de SKSE. Use só os arquivos do 2.2.6. |
| Crash no New Game (`RightHandWeaponSheatheHandler`) | Build sujo. Build limpo. NÃO é a versão do jogo. |
| Conecta mas fica fantasma (não anda/morre) | **SKSE Data/Scripts incompleto** (os .pex). Copie o Data inteiro do SKSE. |
| Conecta mas nunca spawna / `getModCount is not a function` | Patches do cliente (Seção 4) não aplicados. |
| `Unable to load MpClientPlugin, error code 4551` | Smart App Control ligado. Desligue (8.6). |
| `DirectoryMonitor(...PluginsDev) failed with code 2` | Pasta PluginsDev não existe. Crie-a vazia (8.5). |
| Nasce sempre no mesmo lugar após mudar spawn | Servidor não reiniciado (settings sem hot-reload) OU profileId já tem personagem. Reinicie / use profileId novo / apague `world/changeForms`. |
| `coc <cell>` crasha o jogo | `coc`/console de teleporte é incompatível com skymp. Não use. |

---

## Apêndice B — Se a máquina só tem VS 2026 (v145)

Evite — instale o VS 2022. Se for inevitável, foi preciso: (1) trocar
`vcpkg/vcpkg.exe` pelo embutido no VS (`VC\vcpkg\vcpkg.exe`); (2) adicionar o
branch "Visual Studio 18 2026" em `vcpkg/scripts/cmake/vcpkg_configure_cmake.cmake`;
(3) relaxar o guard de versão no `CMakeLists.txt` raiz; (4) forçar
`VCPKG_VISUAL_STUDIO_PATH` e usar o `cmake.exe` do VS no PATH. **Mas de novo: use
o VS 2022 e pule tudo isto.**
