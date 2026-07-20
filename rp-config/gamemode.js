console.log("=== Gamemode Skyrim RP carregado! (v5 - capturador de startPoint) ===");

// Propriedade customizada: contador de mortes (salva no banco automaticamente)
mp.makeProperty("deathCount", {
  isVisibleByOwner: true,
  isVisibleByNeighbors: false,
  updateOwner: "",
  updateNeighbor: ""
});

// Eventos de gamemode = ATRIBUIÇÃO direta (mp.onEvento = fn).
mp["onDeath"] = (...args) => {
  const actorId = args[0];
  if (typeof actorId === "number") {
    const mortes = (mp.get(actorId, "deathCount") ?? 0) + 1;
    mp.set(actorId, "deathCount", mortes);
    console.log(`[MORTE] ator ${actorId.toString(16)} — total: ${mortes}`);
  }
};
mp["onRespawn"] = (...args) => console.log("[RESPAWN]", JSON.stringify(args));

// ---- Capturador de startPoint ----
// Pega o ator do primeiro usuário conectado (qualquer personagem/profile).
function getConnectedActor() {
  for (let uid = 1; uid <= 32; uid++) {
    try {
      const a = mp.getUserActor(uid);
      if (a && a !== 0) return a;
    } catch (e) {}
  }
  return 0;
}

if (globalThis.__rpCapInterval) clearInterval(globalThis.__rpCapInterval);
globalThis.__rpCapInterval = setInterval(() => {
  try {
    const actor = getConnectedActor();
    if (!actor) return;

    const pos = mp.getActorPos(actor);               // [x, y, z]
    const angle = mp.get(actor, "angle");            // [x, y, z]
    const worldOrCell = mp.getActorCellOrWorld(actor); // formId (number)

    if (!Array.isArray(pos) || !Array.isArray(angle)) return;

    const round = (n) => Math.round(n * 100) / 100;
    const startPoint = {
      pos: [round(pos[0]), round(pos[1]), round(pos[2])],
      worldOrCell: "0x" + (worldOrCell >>> 0).toString(16),
      angleZ: round(angle[2]),
    };

    // Só loga quando você anda ~1 unidade ou vira — evita spam parado.
    const key = JSON.stringify(startPoint);
    if (key !== globalThis.__rpCapLast) {
      globalThis.__rpCapLast = key;
      console.log("[STARTPOINT] " + key);
    }
  } catch (e) {
    // ator ainda não pronto — silencia
  }
}, 1000);
