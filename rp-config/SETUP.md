# Setup completo — do fork zerado ao servidor RP no ar

Runbook de reprodução do nosso servidor de Skyrim RP (skymp). Segue isto do zero
numa máquina limpa e você chega exatamente no ponto em que o projeto está hoje:
build funcionando, cliente conectando, spawn em Riverwood, morte/respawn
sincronizados, gamemode com hot-reload.

Foi uma saga longa pra descobrir tudo isto — aqui está condensado pra você não
repetir a dor.

---

## 0. Antes de tudo: de onde forkar

**Forke de `github.com/lucasvaranda/skymp`, branch `main`.** NÃO forke do
oficial (`skyrim-multiplayer/skymp`).

Motivo: a nossa `main` já contém três coisas essenciais que o oficial não tem:
- os **patches do cliente** que fazem o multiplayer funcionar neste runtime
  (commits `feafa4ee` e `56018d66` — detalhados no Apêndice A);
- a pasta **`rp-config/`** com o `gamemode.js`, o `server-settings.json` (spawn
  de Riverwood) e este próprio documento (commit `505c5574`).

Se por algum motivo forkarem do oficial, é obrigatório aplicar os patches do
Apêndice A na mão, senão o cliente conecta mas fica "fantasma" (não anda, não
morre).

Só o repo **skymp** precisa ser buildado pra ter o servidor + cliente no ar. Os
outros (launcher, NirnLabUIPlatform, ied-dev) são para depois.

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

> **IMPORTANTE — toolset:** buildar com **VS 2022 (v143)** é o caminho oficial e
> testado pelo skymp. Buildar com **VS 2026 (v145)** foi possível mas exigiu 3
> gambiarras e não vale a pena. Se a máquina do seu amigo só tem VS 2026, veja o
> Apêndice C. **Recomendação: instale o VS 2022 e ignore o VS 2026.**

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

Depois, abrindo um **novo** PowerShell (pra pegar o PATH atualizado):

```powershell
npm install --global yarn
```

Confira:

```powershell
node --version    # v24.x
yarn --version    # 1.22.x
python --version  # Python 3.9.x
```

> **Gotcha do PATH:** logo depois de instalar, o PATH da sessão atual pode não
> ter node/yarn/python. Abra um shell novo, ou recarregue o PATH do registro. Se
> o build reclamar de "yarn não reconhecido", é isso.

---

## 3. Máquina de DEV — clonar e buildar

### 3.1 Clonar com submódulos

```powershell
cd C:\Users\<voce>\projects\skyrim-rp    # ou onde preferir
git clone --recurse-submodules https://github.com/<SEU-AMIGO>/skymp.git skymp
cd skymp
```

O único submódulo é o `vcpkg`. Se esquecer o `--recurse-submodules`:

```powershell
git submodule update --init
```

### 3.2 Bootstrap do vcpkg

```powershell
.\vcpkg\bootstrap-vcpkg.bat
```

### 3.3 Configurar e buildar (dentro do Developer PowerShell do VS 2022)

O jeito mais confiável é rodar tudo dentro do ambiente do VS 2022, pra ter o
`cl.exe` no PATH. Abra o **"Developer PowerShell for VS 2022"** (menu Iniciar),
OU carregue o ambiente manualmente:

```powershell
# Descobre o instanceId do VS 2022
& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -products Microsoft.VisualStudio.Product.BuildTools -format value -property instanceId
# Carrega o Dev Shell (troque <ID> pelo instanceId acima)
Import-Module "C:\Program Files (x86)\Microsoft Visual Studio\Installer\..\...\Microsoft.VisualStudio.DevShell.dll"  # ou use o atalho "Developer PowerShell for VS 2022"
```

> Na prática: **abra o atalho "Developer PowerShell for VS 2022"** no menu
> Iniciar — é o caminho sem dor. O resto deste passo assume que você está nele.

Configurar (dentro da pasta `skymp`):

```powershell
mkdir build
cd build
cmake .. -G "Visual Studio 17 2022" -A x64
```

- **Sem Skyrim instalado nesta máquina?** É suportado — não passe `-DSKYRIM_DIR`.
  Alguns testes são pulados e alguns scripts Papyrus usam prebuilts. Foi como
  buildamos.
- Se você **tem** o Skyrim nesta máquina, pode passar
  `-DSKYRIM_DIR="C:/Program Files (x86)/Steam/steamapps/common/Skyrim Special Edition"`
  pra usar o compilador oficial de scripts.
- Este passo baixa e compila ~60 dependências via vcpkg. **Demora ~20-30 min na
  primeira vez.** As próximas usam cache.

Buildar:

```powershell
cmake --build . --config Release
```

### 3.4 Artefatos

Saem em `build\dist\`:
- `build\dist\server\` — servidor (gamemode.js, server-settings.json, launch_server.bat, dist_back/…)
- `build\dist\client\Data\` — o mod do cliente (SkyrimPlatform.dll, MpClientPlugin.dll, scripts, CEF)
- `build\dist\papyrus-vm\`

---

## 4. Restaurar a config de RP (gamemode + spawn)

A pasta `build\dist\server\` é **apagada num rebuild limpo**. Por isso a nossa
config vive versionada em `rp-config\`. Depois de cada build, copie de volta:

```powershell
copy rp-config\gamemode.js         build\dist\server\gamemode.js /Y
copy rp-config\server-settings.json build\dist\server\server-settings.json /Y
```

- **`gamemode.js`** — lógica de servidor. Tem hot-reload (salvou, recarregou, sem
  reiniciar). Registra eventos por atribuição direta: `mp.onDeath = fn` (NÃO
  `mp.on("onDeath", fn)`). Atualmente: contador de morte persistente + o
  capturador `[STARTPOINT]`.
- **`server-settings.json`** — contém o spawn de Riverwood (seção 6). NÃO tem
  hot-reload: mudou, tem que reiniciar o servidor.

---

## 5. Servidor — arquivos master (.esm)

O servidor precisa dos 5 masters do Skyrim na pasta `data`. Copie da instalação
do Skyrim (a máquina que roda o servidor precisa ter o Skyrim, OU copie os .esm
de outra máquina):

```powershell
$SK = "C:\Program Files (x86)\Steam\steamapps\common\Skyrim Special Edition\Data"
$DST = "build\dist\server\data"
copy "$SK\Skyrim.esm"     $DST /Y
copy "$SK\Update.esm"     $DST /Y
copy "$SK\Dawnguard.esm"  $DST /Y
copy "$SK\HearthFires.esm" $DST /Y
copy "$SK\Dragonborn.esm" $DST /Y
```

O `loadOrder` no `server-settings.json` já lista esses 5.

---

## 6. Ponto de spawn (Riverwood)

Já está no `rp-config\server-settings.json`:

```json
"startPoints": [
  { "pos": [21941, -44792, -90], "worldOrCell": "0x3c", "angleZ": 0 }
]
```

- `0x3c` = worldspace **Tamriel**. `[21941, -44792]` = marcador de Riverwood. O
  chão ali é Z ≈ -119; usamos **-90** pra dar uma margem de assentamento.
- Como achamos o Z: método **"nasce alto e cai"** — setar Z=8000, logar a posição
  do jogador a cada segundo pelo gamemode, ler o Z onde ele pousa.
- **Só afeta personagens NOVOS.** Personagens existentes carregam da posição
  salva. Pra forçar spawn novo, apague `build\dist\server\world\changeForms\*.json`.
- **NUNCA use `coc`/teleporte de console no skymp** — crasha
  (`EXCEPTION_ACCESS_VIOLATION` em MovementControllerNPC). Pra capturar novos
  pontos de spawn, ande até o local e leia o `[STARTPOINT]` no log do servidor.

Rodar o servidor: duplo-clique em `build\dist\server\launch_server.bat` (ou
`node dist_back\skymp5-server.js` dentro da pasta). Escuta em **UDP 7777** (jogo)
e TCP 3000 (recursos). No boot deve aparecer `=== Gamemode ... carregado! ===`.

---

## 7. Máquina do JOGADOR (cliente) — a parte que mais deu dor

Isto vale pra você E pro seu amigo. Cada jogador precisa disto na própria
máquina.

### 7.1 Skyrim SE 1.6.1170

Instale o Skyrim Special Edition pela Steam. A versão atual é a **1.6.1170** —
é a que usamos. Confirme:

```powershell
(Get-Item "C:\Program Files (x86)\Steam\steamapps\common\Skyrim Special Edition\SkyrimSE.exe").VersionInfo.FileVersion
```

> Nós chegamos a fazer downgrade pra 1.6.640 tentando resolver um crash — **foi
> beco sem saída**. O crash era build sujo, não versão. Fique na 1.6.1170.

### 7.2 SKSE64 2.2.6 — INSTALE COMPLETO (este foi o erro nº 1)

Baixe o **SKSE64 build 2.2.6** (para runtime 1.6.1170) de
`https://skse.silverlock.org/` (a "Current Anniversary Edition build").

**Copie a pasta `Data` INTEIRA do SKSE pra dentro do `Data` do Skyrim** — não só
o loader e a dll. O pacote tem ~62 arquivos `.pex` em `Data/Scripts/`
(`Actor.pex`, `Form.pex`, `ObjectReference.pex`, etc.) que o SkyrimPlatform
**exige como arquivos soltos**. Sem eles, o "coração" Papyrus do SP nunca liga,
o evento `update` nunca dispara, e o cliente conecta mas fica fantasma (não anda,
não morre). Esse foi o bug mais difícil da noite inteira.

Do pacote SKSE extraído:
- `skse64_loader.exe` → raiz do Skyrim (junto do `SkyrimSE.exe`)
- `skse64_1_6_1170.dll` → raiz do Skyrim
- **`Data\` inteiro** (com `Scripts\*.pex`) → `Data\` do Skyrim

> O erro dessa causa aparece SÓ no console de dentro do jogo (tecla `~`):
> `Missing files: [...] reinstalling SkyrimPlatform or/and SKSE may fix that`.

### 7.3 CrashLogger SSE AE 1.24.0

Baixe de `github.com/alandtse/CrashLoggerSSE/releases`. Copie pra
`Data\SKSE\Plugins\`: `CrashLogger.dll` e `msdia140.dll`. Crash logs vão pra
`Documents\My Games\Skyrim Special Edition\SKSE\crash-*.log`.

### 7.4 Deploy do cliente skymp

Copie **todo** o conteúdo de `build\dist\client\Data\` (da máquina de build) pra
dentro do `Data\` do Skyrim:

```powershell
robocopy "<build>\dist\client\Data" "C:\Program Files (x86)\Steam\steamapps\common\Skyrim Special Edition\Data" /E
```

Confirme que ficaram em `Data\SKSE\Plugins\`: `SkyrimPlatform.dll` e
`MpClientPlugin.dll`.

### 7.5 Criar a pasta PluginsDev (senão crasha na inicialização)

```powershell
mkdir "C:\Program Files (x86)\Steam\steamapps\common\Skyrim Special Edition\Data\Platform\PluginsDev"
```

O SkyrimPlatform monitora `Data/Platform/Plugins;Data/Platform/PluginsDev`. A
pasta `PluginsDev` não existe por padrão e o SP só tolera o erro "path not found"
(código 3), não "file not found" (código 2). Criar a pasta vazia resolve o erro
fatal.

### 7.6 DESLIGAR o Smart App Control (Windows 11)

O SAC bloqueia DLLs não-assinadas — inclusive o `MpClientPlugin.dll` que a gente
compila. O sintoma é o cliente carregar mas nunca conectar (`Unable to load
MpClientPlugin, error code 4551` = "política de Controle de Aplicativo bloqueou
este arquivo").

Desligue em: **Segurança do Windows → Controle de aplicativos e navegador →
Configurações do Controle Inteligente de Aplicativos → Desativado**.

> Em builds recentes do Win11 (update de abril/2026+) o toggle é **reversível**
> (liga/desliga sem reinstalar). Em builds antigas, desligar é de mão única
> (só religa reinstalando o Windows). Defender + SmartScreen continuam ativos de
> qualquer forma.

### 7.7 Apontar o cliente pro servidor

Edite `Data\Platform\Plugins\skymp5-client-settings.txt`:

```json
{
  "gameData": { "profileId": 1 },
  "server-ip": "127.0.0.1",
  "server-port": 7777
}
```

- `server-ip`: `127.0.0.1` pra teste local; pra jogar com o amigo, o **IP do
  Hamachi** da máquina que roda o servidor.
- `profileId`: cada número = um personagem persistente diferente. Primeira
  conexão de um profileId novo → abre a criação de personagem (RaceMenu) e cria.
  Reconexão → carrega o mesmo personagem.

---

## 8. Primeiro teste

1. Suba o **servidor** (`launch_server.bat`) — janela preta de console, deixe
   aberta. Deve aparecer `Gamemode ... carregado`.
2. Abra o jogo pelo **`skse64_loader.exe`** — NÃO pelo botão "Jogar" da Steam nem
   pelo `SkyrimSE.exe`.
3. Você **entra conectado automaticamente**. NÃO clique em "New" no menu — isso
   dispara a intro vanilla de Helgen (a carroça), que buga. No skymp você ignora
   o menu; o servidor te spawna.
4. Primeira vez com um profileId novo: abre o RaceMenu → cria o personagem →
   você nasce em Riverwood.
5. No console do servidor deve aparecer `Creating character` / `logged as` e os
   `[STARTPOINT]` mostrando você andando.

---

## Apêndice A — Os patches do cliente (por que existem)

Estes vivem no código-fonte do cliente (`skymp5-client/src/…`) e já estão na
`main` do `lucasvaranda/skymp`. Só precisa reaplicar se forkar do oficial.

Raiz do problema: neste runtime, `sp.Game.getModCount` **não é exposto** como
método (é uma função que o SKSE adiciona, e o SkyrimPlatform só a trata via
`callNative`). Isso quebrava o cliente em dois pontos:

1. **`feafa4ee` — sobreviver ao getModCount ausente.** Os 5 serviços "SweetPie"
   chamavam `getModCount()` no construtor; o erro abortava o `main()` e nenhum
   serviço registrava → o cliente nunca conectava. Fix: guardar `hasSweetPie()`
   com `if (typeof this.sp.Game.getModCount !== "function") return false;`. E no
   handler de spawn (`remoteServer.ts`), trocar `Game.getModCount()`/`getModName`
   por `this.sp.callNative("Game", "getModCount"/"getModName", …)`, com retry por
   tick até o mundo carregar.
2. **`56018d66` — retry do deferred kill.** O `startDeferredKill` rodava num
   único `once("update")` que podia disparar antes do player existir; sem ele, o
   player morria "à moda vanilla", o jogo recarregava o save e o cliente caía pro
   modo single-player, fechando a conexão. Fix: re-armar até o player existir e
   re-aplicar a cada `gameLoad`.

---

## Apêndice B — Troubleshooting (sintoma → causa)

| Sintoma | Causa / solução |
|---|---|
| Build: "yarn não é reconhecido" | PATH não recarregado. Abra shell novo. |
| Build: vcpkg "Unable to find a valid Visual Studio instance" | Você está usando VS 2026. Use VS 2022 (v143). |
| Jogo abre e fecha na hora, sem aviso | SKSE incompleto ou versão errada. Confira runtime 1.6.1170 + SKSE 2.2.6 completo. |
| SKSE64 Loader: "Couldn't find skse64_steam_loader.dll" | Você misturou versões de SKSE. Use só os arquivos do 2.2.6. |
| Crash no New Game (`RightHandWeaponSheatheHandler`) | Build sujo. Faça build limpo. NÃO é a versão do jogo. |
| Cliente conecta mas fica fantasma (não anda/morre) | **SKSE Data/Scripts incompleto** (os .pex). Copie o Data inteiro do SKSE. |
| `Unable to load MpClientPlugin, error code 4551` | Smart App Control ligado. Desligue (7.6). |
| `DirectoryMonitor(Data/Platform/PluginsDev) failed with code 2` | Pasta PluginsDev não existe. Crie-a vazia (7.5). |
| Nasce sempre no mesmo lugar depois de mudar o spawn | Servidor não reiniciado (settings não têm hot-reload) OU o profileId já tem personagem salvo. Reinicie o servidor e/ou use profileId novo / apague `world/changeForms`. |
| `coc <cell>` crasha o jogo | `coc`/console de teleporte é incompatível com skymp. Não use. |

---

## Apêndice C — Se a máquina só tem VS 2026 (v145)

Evite se puder — instale o VS 2022. Mas se for inevitável, foi preciso: (1)
trocar o `vcpkg/vcpkg.exe` pelo mais novo embutido no VS
(`VC\vcpkg\vcpkg.exe`); (2) adicionar o branch do "Visual Studio 18 2026" no
helper legado `vcpkg/scripts/cmake/vcpkg_configure_cmake.cmake`; (3) relaxar o
guard de versão no `CMakeLists.txt` raiz; (4) forçar `VCPKG_VISUAL_STUDIO_PATH`
e usar o `cmake.exe` do VS no PATH. Detalhes ficaram no histórico do projeto —
mas de novo: **use o VS 2022 e pule tudo isto.**
