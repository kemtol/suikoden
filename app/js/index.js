        $(function () {
            const $arena = $("#arena");
            const canvas = $arena[0];
            const ctx = canvas.getContext("2d");

            const turnInfoEl = $("#turnInfo");
            const queueInfoEl = $("#queueInfo");
            const timerBarEl = $("#timerBar");
            const questionTextEl = $("#questionText");
            const answersEl = $("#answers");
            const messageEl = $("#message");
            const quizOverlayEl = $("#quizOverlay");
            const logEl = $("#battleLog");
            const pauseBtn = $("#pauseBtn");

            const TEAM_INFO = [
                { id: 0, name: "Tim Matahari", color: "#4ea5ff", accent: "#90d2ff" },
                { id: 1, name: "Tim Pelangi", color: "#ff7d73", accent: "#ffc7a8" }
            ];

            const FORMATION_RATIO = {
                0: [
                    { x: 0.693, y: 0.596 },
                    { x: 0.789, y: 0.732 },
                    { x: 0.598, y: 0.793 }
                ],
                1: [
                    { x: 0.307, y: 0.382 },
                    { x: 0.211, y: 0.529 },
                    { x: 0.4, y: 0.589 }
                ]
            };

            const NAME_POOL = {
                0: ["Ari", "Bela", "Ciko"],
                1: ["Dina", "Edo", "Fafa"]
            };

      const DEFAULT_QUESTION_BANK = [
        { q: "Warna pisang matang biasanya...", correct: "Kuning", wrong: ["Biru", "Ungu", "Hitam"] },
        { q: "Hewan yang bilang 'meong' adalah...", correct: "Kucing", wrong: ["Sapi", "Ayam", "Ikan"] },
        { q: "Angka setelah 2 adalah...", correct: "3", wrong: ["1", "4", "5"] },
        { q: "Bentuk bola itu...", correct: "Bulat", wrong: ["Kotak", "Segitiga", "Panjang"] },
        { q: "Kita melihat dengan...", correct: "Mata", wrong: ["Telinga", "Hidung", "Kaki"] },
        { q: "1 + 1 = ...", correct: "2", wrong: ["1", "3", "4"] }
      ];

      let questionBank = [...DEFAULT_QUESTION_BANK];

            const BASE_DELAY = 12;
            const QUESTION_DURATION = 10;
            const NEXT_TURN_DELAY = 1.9;

            const state = {
                phase: "idle",
                units: [],
                currentActorId: null,
                currentQuestion: null,
                questionLeft: QUESTION_DURATION,
                questionEndsAt: 0,
                timeline: 0,
                turnCount: 0,
                lastQuestionIndex: -1,
                teamStreak: [0, 0],
                anim: null,
                effects: [],
                logs: [],
                winnerTeam: null,
                pendingNextTurnAt: 0,
                isPaused: false,
                pausedAt: 0,
                message: ""
            };

            function clamp(value, min, max) {
                return Math.max(min, Math.min(max, value));
            }

            function rand(min, max) {
                return min + Math.random() * (max - min);
            }

            function randInt(min, max) {
                return Math.floor(rand(min, max + 1));
            }

            function shuffle(arr) {
                const a = [...arr];
                for (let i = a.length - 1; i > 0; i -= 1) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [a[i], a[j]] = [a[j], a[i]];
                }
                return a;
            }

            function getUnit(id) {
                return state.units.find((u) => u.id === id);
            }

            function getAliveUnits(teamId) {
                return state.units.filter((u) => u.team === teamId && u.hp > 0);
            }

            function getTeamName(teamId) {
                return TEAM_INFO[teamId].name;
            }

            function roundedRectPath(x, y, w, h, r) {
                const rr = Math.min(r, w * 0.5, h * 0.5);
                ctx.beginPath();
                ctx.moveTo(x + rr, y);
                ctx.lineTo(x + w - rr, y);
                ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
                ctx.lineTo(x + w, y + h - rr);
                ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
                ctx.lineTo(x + rr, y + h);
                ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
                ctx.lineTo(x, y + rr);
                ctx.quadraticCurveTo(x, y, x + rr, y);
                ctx.closePath();
            }

            function addLog(text) {
                state.logs.unshift(text);
                if (state.logs.length > 8) state.logs.pop();
                logEl.html(state.logs.map((line) => `- ${line}`).join("<br />"));
            }

            function setMessage(text) {
                state.message = text;
                messageEl.text(text);
            }

      function createUnits() {
        const units = [];
        for (let team = 0; team < 2; team += 1) {
          for (let slot = 0; slot < 3; slot += 1) {
                        units.push({
                            id: `T${team}-${slot}`,
                            team,
                            slot,
                            name: NAME_POOL[team][slot],
                            maxHp: 96,
                            hp: 96,
                            atk: 16 + slot * 2,
                            speed: 1 + slot * 0.07 + rand(-0.03, 0.03),
                            nextTurn: rand(0, 5) + slot * 0.7 + team * 0.25
                        });
                    }
        }
        return units;
      }

      async function loadQuestionBank() {
        try {
          const data = await $.getJSON(`./data/bank-soal.json?v=${Date.now()}`);
          if (!Array.isArray(data)) throw new Error("Format bank-soal.json harus array");

          const cleaned = data
            .filter((item) => item && typeof item === "object")
            .filter(
              (item) =>
                typeof item.q === "string" &&
                typeof item.correct === "string" &&
                Array.isArray(item.wrong) &&
                item.wrong.length >= 3
            )
            .map((item) => ({
              q: item.q.trim(),
              correct: item.correct.trim(),
              wrong: item.wrong.slice(0, 3).map((opt) => String(opt).trim())
            }))
            .filter((item) => item.q && item.correct && item.wrong.every((opt) => opt.length > 0));

          if (cleaned.length < 10) {
            throw new Error("Jumlah soal valid kurang dari 10");
          }

          questionBank = cleaned;
          addLog(`Bank soal aktif: ${cleaned.length} pertanyaan.`);
        } catch (error) {
          questionBank = [...DEFAULT_QUESTION_BANK];
          addLog("Gagal memuat bank-soal.json, pakai soal cadangan.");
        }
      }

      function pickQuestion() {
        if (!questionBank.length) {
          questionBank = [...DEFAULT_QUESTION_BANK];
        }

        let idx = state.lastQuestionIndex;
        let guard = 0;
        while (idx === state.lastQuestionIndex && guard < 10) {
          idx = randInt(0, questionBank.length - 1);
          guard += 1;
        }

        state.lastQuestionIndex = idx;
        const source = questionBank[idx];
        const options = shuffle([source.correct, ...source.wrong]);

                return {
                    text: source.q,
                    options,
                    answerIndex: options.indexOf(source.correct)
                };
            }

            function renderAnswers(question, disabled = false) {
                answersEl.empty();
                question.options.forEach((opt, index) => {
                    const btn = $("<button>", {
                        type: "button",
                        class: "answer-btn",
                        text: `${String.fromCharCode(65 + index)}. ${opt}`,
                        disabled
                    });
                    btn.on("click", () => submitAnswer(index, false));
                    answersEl.append(btn);
                });
            }

            function markAnswerButtons(selectedIndex, correctIndex, timeout) {
                const buttons = answersEl.find("button");
                buttons.each((idx, el) => {
                    const btn = $(el);
                    btn.prop("disabled", true);
                    if (idx === correctIndex) btn.addClass("correct");
                    if (!timeout && idx === selectedIndex && selectedIndex !== correctIndex) {
                        btn.addClass("wrong");
                    }
                });
            }

            function updateTopInfo() {
                const actor = getUnit(state.currentActorId);
                if (actor) {
                    turnInfoEl.text(`Giliran: ${actor.name} (${getTeamName(actor.team)}) | Combo chain tim: ${state.teamStreak[actor.team]}/3`);
                } else {
                    turnInfoEl.text("Giliran: -");
                }

                const queue = state.units
                    .filter((u) => u.hp > 0)
                    .slice()
                    .sort((a, b) => a.nextTurn - b.nextTurn)
                    .slice(0, 6)
                    .map((u) => `${u.name}(${u.team === 0 ? "M" : "P"})`)
                    .join(" -> ");

                queueInfoEl.text(`Antrian turn: ${queue || "-"}`);
            }

      function updateTimerUi() {
        const ratio = clamp(state.questionLeft / QUESTION_DURATION, 0, 1);
        timerBarEl.css("width", `${ratio * 100}%`);
        timerBarEl.css("background", ratio > 0.5 ? "#56da8b" : ratio > 0.25 ? "#e7c942" : "#e86f61");
      }

            function syncQuizOverlay() {
                const showQuiz = state.phase === "question";
                quizOverlayEl.toggleClass("passive", !showQuiz);
                quizOverlayEl.toggleClass("hidden", !showQuiz);
            }

            function getBasePosition(unit) {
                const ratio = FORMATION_RATIO[unit.team][unit.slot];
                return {
                    x: canvas.width * ratio.x,
                    y: canvas.height * ratio.y
                };
            }

            function pushFloatingText(unit, text, color, size = 20) {
                const base = getBasePosition(unit);
                state.effects.push({
                    x: base.x + rand(-16, 16),
                    y: base.y - 86,
                    vy: -38,
                    life: 1,
                    text,
                    color,
                    size
                });
            }

            function chooseRandomTarget(teamId) {
                const enemies = getAliveUnits(teamId);
                return enemies[randInt(0, enemies.length - 1)];
            }

            function startTurn() {
                if (state.winnerTeam !== null) return;

                const alive = state.units.filter((u) => u.hp > 0);
                if (alive.length === 0) return;

                alive.sort((a, b) => a.nextTurn - b.nextTurn || b.speed - a.speed);
                const actor = alive[0];

                state.currentActorId = actor.id;
                state.timeline = actor.nextTurn;
                state.currentQuestion = pickQuestion();
                state.questionLeft = QUESTION_DURATION;
                state.questionEndsAt = performance.now() / 1000 + QUESTION_DURATION;
                state.phase = "question";
                state.turnCount += 1;
                syncQuizOverlay();

                questionTextEl.text(state.currentQuestion.text);
                renderAnswers(state.currentQuestion, false);
                setMessage(`${actor.name} dari ${getTeamName(actor.team)} sedang menjawab.`);
                updateTopInfo();
                updateTimerUi();
            }

            function submitAnswer(selectedIndex, timeout) {
                if (state.phase !== "question" || state.isPaused) return;

                const actor = getUnit(state.currentActorId);
                if (!actor || actor.hp <= 0) return;

                const q = state.currentQuestion;
                const isCorrect = !timeout && selectedIndex === q.answerIndex;
                const responseRatio = clamp(state.questionLeft / QUESTION_DURATION, 0, 1);
                const elapsed = QUESTION_DURATION - state.questionLeft;

                state.phase = "resolving";
                syncQuizOverlay();
                markAnswerButtons(selectedIndex, q.answerIndex, timeout);

                actor.nextTurn = state.timeline + BASE_DELAY / actor.speed;

                if (!isCorrect) {
                    state.teamStreak[actor.team] = 0;
                    actor.nextTurn += 1.8;

                    state.anim = {
                        kind: "miss",
                        actorId: actor.id,
                        targetId: null,
                        combo: false,
                        damage: 0,
                        bonus: null,
                        t: 0,
                        duration: 0.72,
                        impactAt: 0,
                        applied: true
                    };

                    const missReason = timeout ? "Waktu habis" : "Jawaban salah";
                    setMessage(`${missReason}. Serangan gagal.`);
                    addLog(`${actor.name} (${getTeamName(actor.team)}) gagal menyerang.`);
                    updateTopInfo();
                    return;
                }

                state.teamStreak[actor.team] += 1;
                const comboStrike = state.teamStreak[actor.team] >= 3;
                if (comboStrike) state.teamStreak[actor.team] = 0;

                const target = chooseRandomTarget(actor.team === 0 ? 1 : 0);

                let damage = randInt(actor.atk + 7, actor.atk + 13);
                damage += Math.floor(responseRatio * 5);
                if (comboStrike) damage += randInt(9, 13);

                let bonus = null;
                if (elapsed <= 6.2) {
                    if (Math.random() < 0.5) {
                        const heal = 2 + Math.floor(responseRatio * 7);
                        actor.hp = Math.min(actor.maxHp, actor.hp + heal);
                        bonus = { type: "heal", value: heal };
                    } else {
                        const turnBoost = 1.2 + responseRatio * 2.8;
                        actor.nextTurn = Math.max(state.timeline + 4.2, actor.nextTurn - turnBoost);
                        bonus = { type: "speed", value: turnBoost };
                    }
                }

                state.anim = {
                    kind: "attack",
                    actorId: actor.id,
                    targetId: target.id,
                    combo: comboStrike,
                    damage,
                    bonus,
                    t: 0,
                    duration: comboStrike ? 1.18 : 0.94,
                    impactAt: comboStrike ? 0.43 : 0.49,
                    applied: false
                };

                if (comboStrike) {
                    setMessage("Combo Strike! 3 jawaban benar beruntun.");
                    addLog(`${actor.name} mengaktifkan Combo Strike ke ${target.name}!`);
                } else {
                    setMessage("Jawaban benar. Serangan diluncurkan!");
                    addLog(`${actor.name} menjawab benar dan menyerang ${target.name}.`);
                }

                if (bonus) {
                    if (bonus.type === "heal") {
                        pushFloatingText(actor, `+${bonus.value} HP`, "#7cffb0", 18);
                        addLog(`${actor.name} mendapat bonus cepat: +${bonus.value} HP.`);
                    } else {
                        pushFloatingText(actor, "Turn Lebih Cepat", "#8fd8ff", 16);
                        addLog(`${actor.name} mendapat bonus cepat: giliran berikutnya dipercepat.`);
                    }
                }

                updateTopInfo();
            }

            function applyAttackImpact(anim) {
                const target = getUnit(anim.targetId);
                if (!target || target.hp <= 0) return;

                target.hp = Math.max(0, target.hp - anim.damage);
                pushFloatingText(target, `-${anim.damage}`, "#ffe27a", 24);
                if (anim.combo) {
                    pushFloatingText(target, "COMBO 3x!!", "#ff8f8f", 22);
                }

                addLog(`${target.name} terkena ${anim.damage} damage.`);
                if (target.hp <= 0) {
                    addLog(`${target.name} tumbang.`);
                }
            }

            function evaluateWinner() {
                const aAlive = getAliveUnits(0).length > 0;
                const bAlive = getAliveUnits(1).length > 0;

                if (aAlive && bAlive) return null;
                if (aAlive) return 0;
                if (bAlive) return 1;
                return -1;
            }

            function finishResolution() {
                const winner = evaluateWinner();
                if (winner !== null) {
                    state.winnerTeam = winner;
                    state.phase = "gameover";
                    syncQuizOverlay();
                    questionTextEl.text(
                        winner >= 0
                            ? `Battle selesai. Pemenang: ${getTeamName(winner)}.`
                            : "Battle selesai. Hasil imbang."
                    );

                    answersEl.empty();
                    if (winner >= 0) {
                        setMessage(`${getTeamName(winner)} menang! Tekan R untuk battle baru.`);
                        addLog(`Pemenang akhir: ${getTeamName(winner)}.`);
                    } else {
                        setMessage("Kedua tim tumbang bersamaan. Imbang.");
                        addLog("Hasil akhir: imbang.");
                    }
                    updateTopInfo();
                    state.questionLeft = 0;
                    updateTimerUi();
                    return;
                }

                state.phase = "transition";
                state.pendingNextTurnAt = performance.now() / 1000 + NEXT_TURN_DELAY;
                syncQuizOverlay();
            }

            function resetGame() {
                state.units = createUnits();
                state.currentActorId = null;
                state.currentQuestion = null;
                state.questionLeft = QUESTION_DURATION;
                state.questionEndsAt = 0;
                state.timeline = 0;
                state.turnCount = 0;
                state.lastQuestionIndex = -1;
                state.teamStreak = [0, 0];
                state.anim = null;
                state.effects = [];
                state.logs = [];
                state.winnerTeam = null;
                state.pendingNextTurnAt = 0;
                state.isPaused = false;
                state.pausedAt = 0;
                state.phase = "idle";
                pauseBtn.text("Pause");
                syncQuizOverlay();

                addLog("Battle baru dimulai.");
                addLog("Target: kalahkan semua anggota tim lawan.");

                startTurn();
            }

            function updateEffects(dt) {
                for (let i = state.effects.length - 1; i >= 0; i -= 1) {
                    const fx = state.effects[i];
                    fx.life -= dt;
                    fx.y += fx.vy * dt;
                    fx.vy += 22 * dt;
                    if (fx.life <= 0) state.effects.splice(i, 1);
                }
            }

            function getUnitRender(unit, time) {
                const base = getBasePosition(unit);
                let x = base.x;
                let y = base.y;
                let flash = 0;

                if (unit.hp > 0) {
                    y += Math.sin(time * 4 + unit.slot * 1.6 + unit.team) * 2.2;
                }

                if (state.anim) {
                    const a = state.anim;
                    const p = clamp(a.t / a.duration, 0, 1);

                    if (a.actorId === unit.id) {
                        if (a.kind === "attack") {
                            const target = getUnit(a.targetId);
                            if (target) {
                                const to = getBasePosition(target);
                                const dx = to.x - base.x;
                                const dy = to.y - base.y;
                                const dist = Math.max(1, Math.hypot(dx, dy));
                                const ux = dx / dist;
                                const uy = dy / dist;
                                const maxShift = Math.min(a.combo ? 190 : 150, dist * 0.48);

                                let dash = 0;
                                if (p < 0.53) {
                                    dash = Math.sin((p / 0.53) * (Math.PI * 0.5));
                                } else {
                                    dash = Math.sin(((1 - p) / 0.47) * (Math.PI * 0.5));
                                }

                                x += ux * maxShift * dash;
                                y += uy * maxShift * dash;
                            }

                            y -= Math.sin(p * Math.PI) * (a.combo ? 18 : 11);
                        } else if (a.kind === "miss") {
                            x += Math.sin(p * 26) * (1 - p) * 9;
                            y += Math.cos(p * 22) * (1 - p) * 4;
                        }
                    }

                    if (a.targetId === unit.id && a.kind === "attack") {
                        if (p > a.impactAt && p < a.impactAt + 0.25) {
                            const local = (p - a.impactAt) / 0.25;
                            const magnitude = (a.combo ? 14 : 8) * (1 - local);
                            const actor = getUnit(a.actorId);
                            if (actor) {
                                const from = getBasePosition(actor);
                                const dx = base.x - from.x;
                                const dy = base.y - from.y;
                                const dist = Math.max(1, Math.hypot(dx, dy));
                                x += (dx / dist) * Math.sin(local * 38) * magnitude;
                                y += (dy / dist) * Math.cos(local * 34) * magnitude * 0.65;
                            }
                            flash = 1 - local;
                        }
                    }
                }

                return { x, y, flash };
            }

            function drawBackground(time) {
                const w = canvas.width;
                const h = canvas.height;

                const sky = ctx.createLinearGradient(0, 0, 0, h);
                sky.addColorStop(0, "#13314a");
                sky.addColorStop(0.45, "#19465a");
                sky.addColorStop(1, "#0d1e2f");
                ctx.fillStyle = sky;
                ctx.fillRect(0, 0, w, h);

                for (let i = 0; i < 7; i += 1) {
                    const y = h * 0.296 + i * (h * 0.043);
                    const alpha = 0.22 - i * 0.022;
                    ctx.fillStyle = `rgba(10, 27, 21, ${alpha})`;
                    ctx.beginPath();
                    ctx.moveTo(0, y + h * 0.054);
                    for (let x = 0; x <= w; x += 70) {
                        const peak = y - h * 0.05 - ((x + i * 23) % 120) * ((h / 560) * 0.22);
                        ctx.lineTo(x, peak);
                    }
                    ctx.lineTo(w, y + h * 0.054);
                    ctx.closePath();
                    ctx.fill();
                }

                const glow = 0.55 + Math.sin(time * 1.4) * 0.08;
                ctx.fillStyle = `rgba(180, 220, 255, ${glow * 0.2})`;
                ctx.beginPath();
                ctx.ellipse(w * 0.491, h * 0.17, w * 0.102, h * 0.075, 0, 0, Math.PI * 2);
                ctx.fill();

                const groundStartY = h * 0.464;
                const ground = ctx.createLinearGradient(0, groundStartY, 0, h);
                ground.addColorStop(0, "#1f4f5d");
                ground.addColorStop(1, "#112e38");
                ctx.fillStyle = ground;
                ctx.fillRect(0, groundStartY, w, h - groundStartY);

                ctx.fillStyle = "rgba(40, 95, 78, 0.3)";
                for (let x = 0; x < w; x += w * 0.039) {
                    const wave = Math.sin(time * 2 + x * 0.03) * 4;
                    ctx.fillRect(x, h * 0.625 + wave, w * 0.024, h * 0.161);
                }

                ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
                ctx.beginPath();
                ctx.ellipse(w * 0.5, h * 0.75, w * 0.389, h * 0.164, 0, 0, Math.PI * 2);
                ctx.fill();
            }

            function drawTeamPanel(teamId, x, y) {
                const info = TEAM_INFO[teamId];
                const alive = getAliveUnits(teamId).length;

                ctx.fillStyle = "rgba(8, 15, 25, 0.58)";
                roundedRectPath(x, y, 210, 64, 10);
                ctx.fill();
                ctx.strokeStyle = info.color;
                ctx.lineWidth = 1.4;
                ctx.stroke();

                ctx.fillStyle = info.accent;
                ctx.font = "bold 16px Trebuchet MS, sans-serif";
                ctx.fillText(info.name, x + 12, y + 24);

                ctx.fillStyle = "#d4e9f8";
                ctx.font = "13px Trebuchet MS, sans-serif";
                ctx.fillText(`Alive: ${alive}/3`, x + 12, y + 45);
                ctx.fillText(`Combo: ${state.teamStreak[teamId]}/3`, x + 98, y + 45);
            }

            function drawTurnArrow(x, y, time, color) {
                const bob = Math.sin(time * 7) * 3;
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.moveTo(x, y - 8 + bob);
                ctx.lineTo(x - 10, y - 24 + bob);
                ctx.lineTo(x + 10, y - 24 + bob);
                ctx.closePath();
                ctx.fill();
            }

            function drawUnit(unit, render, time) {
                const team = TEAM_INFO[unit.team];
                const hpRatio = clamp(unit.hp / unit.maxHp, 0, 1);
                const facing = unit.team === 0 ? -1 : 1;
                const knockedOut = unit.hp <= 0;

                ctx.fillStyle = knockedOut ? "rgba(0, 0, 0, 0.12)" : "rgba(0, 0, 0, 0.26)";
                ctx.beginPath();
                ctx.ellipse(render.x, render.y + 31, 34, 10, 0, 0, Math.PI * 2);
                ctx.fill();

                ctx.save();
                ctx.translate(render.x, render.y);
                if (facing === -1) ctx.scale(-1, 1);

                if (knockedOut) {
                    ctx.rotate(-1.1);
                    ctx.translate(0, 20);
                    ctx.globalAlpha = 0.48;
                }

                const active = state.currentActorId === unit.id && state.phase !== "gameover";
                if (active) {
                    const auraA = 0.26 + Math.sin(time * 8) * 0.08;
                    ctx.fillStyle = `rgba(255, 244, 130, ${auraA})`;
                    ctx.beginPath();
                    ctx.ellipse(0, -44, 34, 18, 0, 0, Math.PI * 2);
                    ctx.fill();
                }

                if (state.anim && state.anim.combo && state.anim.actorId === unit.id) {
                    const pulse = 0.3 + Math.sin(time * 18) * 0.1;
                    ctx.strokeStyle = `rgba(255, 226, 120, ${pulse})`;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.arc(0, -40, 42, 0, Math.PI * 2);
                    ctx.stroke();
                }

                ctx.fillStyle = "#223244";
                roundedRectPath(-12, -8, 10, 34, 4);
                ctx.fill();
                roundedRectPath(2, -8, 10, 34, 4);
                ctx.fill();

                ctx.fillStyle = team.color;
                roundedRectPath(-22, -60, 44, 56, 10);
                ctx.fill();

                ctx.fillStyle = "rgba(255,255,255,0.16)";
                roundedRectPath(-18, -56, 14, 38, 5);
                ctx.fill();

                ctx.fillStyle = team.accent;
                roundedRectPath(-10, -86, 20, 26, 9);
                ctx.fill();

                ctx.fillStyle = "#13263a";
                ctx.beginPath();
                ctx.arc(-3, -80, 2.2, 0, Math.PI * 2);
                ctx.arc(3, -80, 2.2, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = team.color;
                roundedRectPath(-27, -54, 8, 30, 4);
                ctx.fill();

                ctx.strokeStyle = "#dbe8f2";
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(20, -51);
                ctx.lineTo(35, -72);
                ctx.stroke();

                ctx.strokeStyle = "#ffd27f";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(18, -45);
                ctx.lineTo(31, -62);
                ctx.stroke();

                if (render.flash > 0) {
                    ctx.fillStyle = `rgba(255,255,255,${0.45 * render.flash})`;
                    ctx.fillRect(-35, -98, 70, 128);
                }

                ctx.restore();

                const barW = 78;
                const barX = render.x - barW * 0.5;
                const barY = render.y - 108;

                ctx.fillStyle = "rgba(5, 10, 18, 0.7)";
                roundedRectPath(barX, barY, barW, 10, 5);
                ctx.fill();

                const hpColor = hpRatio > 0.55 ? "#5be98d" : hpRatio > 0.25 ? "#ffd166" : "#ff6b6b";
                ctx.fillStyle = hpColor;
                roundedRectPath(barX + 1, barY + 1, (barW - 2) * hpRatio, 8, 4);
                ctx.fill();

                ctx.fillStyle = "#eaf6ff";
                ctx.font = "bold 13px Trebuchet MS, sans-serif";
                ctx.textAlign = "center";
                ctx.fillText(`${unit.name} ${unit.hp}/${unit.maxHp}`, render.x, barY - 6);
                ctx.textAlign = "left";

                if (state.currentActorId === unit.id && state.phase !== "gameover") {
                    drawTurnArrow(render.x, barY - 4, time, "#ffe57a");
                }
            }

            function drawAttackSlash(time) {
                if (!state.anim || state.anim.kind !== "attack") return;

                const p = clamp(state.anim.t / state.anim.duration, 0, 1);
                const actor = getUnit(state.anim.actorId);
                const target = getUnit(state.anim.targetId);
                if (!actor || !target) return;

                const fromBase = getBasePosition(actor);
                const toBase = getBasePosition(target);
                const from = { x: fromBase.x, y: fromBase.y - 56 };
                const to = { x: toBase.x, y: toBase.y - 68 };
                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const dist = Math.max(1, Math.hypot(dx, dy));
                const ux = dx / dist;
                const uy = dy / dist;
                const nx = -uy;
                const ny = ux;

                const core = clamp(1 - Math.abs(p - state.anim.impactAt) / 0.38, 0, 1);
                if (core <= 0) return;

                const slashCount = state.anim.combo ? 4 : 2;
                for (let i = 0; i < slashCount; i += 1) {
                    const rank = i - (slashCount - 1) * 0.5;
                    const offset = rank * (state.anim.combo ? 11 : 8);
                    const jitter = Math.sin(time * (18 + i * 3) + i) * (state.anim.combo ? 2.8 : 1.9) * core;
                    const sx = from.x + ux * 26 + nx * (offset + jitter);
                    const sy = from.y + uy * 26 + ny * (offset + jitter);
                    const ex = to.x - ux * 16 + nx * (offset * 0.45 - jitter * 0.4);
                    const ey = to.y - uy * 16 + ny * (offset * 0.45 - jitter * 0.4);

                    ctx.strokeStyle = `rgba(255, 244, 176, ${0.12 + core * 0.54})`;
                    ctx.lineWidth = state.anim.combo ? 7 : 5;
                    ctx.beginPath();
                    ctx.moveTo(sx, sy);
                    ctx.lineTo(ex, ey);
                    ctx.stroke();

                    ctx.strokeStyle = state.anim.combo
                        ? `rgba(255, 116, 116, ${0.15 + core * 0.7})`
                        : `rgba(255, 170, 115, ${0.15 + core * 0.62})`;
                    ctx.lineWidth = state.anim.combo ? 3 : 2;
                    ctx.beginPath();
                    ctx.moveTo(sx + nx * 1.2, sy + ny * 1.2);
                    ctx.lineTo(ex + nx * 1.2, ey + ny * 1.2);
                    ctx.stroke();
                }

                const burst = clamp(1 - Math.abs(p - state.anim.impactAt) / 0.16, 0, 1);
                if (burst > 0) {
                    const hx = to.x;
                    const hy = to.y;
                    ctx.strokeStyle = state.anim.combo
                        ? `rgba(255, 128, 128, ${0.2 + burst * 0.72})`
                        : `rgba(255, 213, 132, ${0.15 + burst * 0.58})`;
                    ctx.lineWidth = state.anim.combo ? 4 : 3;
                    ctx.beginPath();
                    ctx.arc(hx, hy, 12 + burst * (state.anim.combo ? 42 : 28), 0, Math.PI * 2);
                    ctx.stroke();

                    const rays = state.anim.combo ? 9 : 6;
                    for (let r = 0; r < rays; r += 1) {
                        const angle = (Math.PI * 2 * r) / rays + time * 5;
                        const len = 14 + burst * (state.anim.combo ? 34 : 22);
                        const x1 = hx + Math.cos(angle) * 8;
                        const y1 = hy + Math.sin(angle) * 8;
                        const x2 = hx + Math.cos(angle) * (8 + len);
                        const y2 = hy + Math.sin(angle) * (8 + len);
                        ctx.strokeStyle = `rgba(255, 245, 205, ${0.18 + burst * 0.58})`;
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.moveTo(x1, y1);
                        ctx.lineTo(x2, y2);
                        ctx.stroke();
                    }
                }

                if (state.anim.combo) {
                    const comboAlpha = clamp(1 - Math.abs(p - (state.anim.impactAt + 0.06)) / 0.32, 0, 1);
                    if (comboAlpha > 0) {
                        const tx = (from.x + to.x) * 0.5;
                        const ty = Math.min(from.y, to.y) - 58 - Math.sin(time * 14) * 3;
                        const size = 24 + comboAlpha * 18;
                        ctx.textAlign = "center";
                        ctx.fillStyle = `rgba(255, 237, 141, ${0.25 + comboAlpha * 0.75})`;
                        ctx.font = `bold ${size}px Trebuchet MS, sans-serif`;
                        ctx.fillText("COMBO 3x!!", tx + 2, ty + 2);
                        ctx.fillStyle = `rgba(255, 103, 103, ${0.2 + comboAlpha * 0.8})`;
                        ctx.fillText("COMBO 3x!!", tx, ty);
                        ctx.textAlign = "left";
                    }
                }
            }

            function drawEffects() {
                for (const fx of state.effects) {
                    ctx.globalAlpha = clamp(fx.life, 0, 1);
                    ctx.fillStyle = fx.color;
                    ctx.font = `bold ${fx.size}px Trebuchet MS, sans-serif`;
                    ctx.textAlign = "center";
                    ctx.fillText(fx.text, fx.x, fx.y);
                    ctx.textAlign = "left";
                    ctx.globalAlpha = 1;
                }
            }

            function drawOverlay() {
                if (state.isPaused) {
                    const w = canvas.width;
                    const h = canvas.height;
                    const boxW = Math.min(w * 0.5, 420);
                    const boxH = Math.min(h * 0.16, 120);
                    const boxX = (w - boxW) * 0.5;
                    const boxY = h * 0.12;

                    ctx.fillStyle = "rgba(7, 12, 20, 0.62)";
                    roundedRectPath(boxX, boxY, boxW, boxH, 12);
                    ctx.fill();
                    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
                    ctx.lineWidth = 2;
                    ctx.stroke();

                    ctx.textAlign = "center";
                    ctx.fillStyle = "#ffffff";
                    ctx.font = `bold ${Math.max(18, Math.floor(h * 0.04))}px Trebuchet MS, sans-serif`;
                    ctx.fillText("PAUSE", w * 0.5, boxY + boxH * 0.58);
                    ctx.textAlign = "left";
                }

                if (state.phase !== "gameover") return;

                const w = canvas.width;
                const h = canvas.height;
                const boxW = Math.min(w * 0.72, 610);
                const boxH = Math.min(h * 0.28, 150);
                const boxX = (w - boxW) * 0.5;
                const boxY = h * 0.36;

                ctx.fillStyle = "rgba(7, 12, 20, 0.56)";
                roundedRectPath(boxX, boxY, boxW, boxH, 16);
                ctx.fill();
                ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
                ctx.lineWidth = 2;
                ctx.stroke();

                ctx.textAlign = "center";
                ctx.fillStyle = "#ffffff";
                ctx.font = `bold ${Math.max(26, Math.floor(h * 0.058))}px Trebuchet MS, sans-serif`;
                ctx.fillText("BATTLE SELESAI", w * 0.5, boxY + boxH * 0.38);

                ctx.font = `bold ${Math.max(18, Math.floor(h * 0.036))}px Trebuchet MS, sans-serif`;
                if (state.winnerTeam >= 0) {
                    ctx.fillStyle = TEAM_INFO[state.winnerTeam].accent;
                    ctx.fillText(`${getTeamName(state.winnerTeam)} MENANG`, w * 0.5, boxY + boxH * 0.68);
                } else {
                    ctx.fillStyle = "#ffe39f";
                    ctx.fillText("HASIL IMBANG", w * 0.5, boxY + boxH * 0.68);
                }

                ctx.textAlign = "left";
            }

            function draw(time) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                drawBackground(time);
                const panelW = 210;
                const panelH = 64;
                const panelPad = 20;
                const isDesktop = window.matchMedia("(min-width: 769px)").matches;
                drawTeamPanel(1, panelPad, panelPad);
                if (isDesktop) {
                    drawTeamPanel(0, canvas.width - panelW - panelPad, panelPad);
                } else {
                    drawTeamPanel(0, canvas.width - panelW - panelPad, canvas.height - panelH - panelPad);
                }

                const rendered = state.units
                    .map((u) => ({ unit: u, render: getUnitRender(u, time) }))
                    .sort((a, b) => a.render.y - b.render.y);

                drawAttackSlash(time);
                for (const item of rendered) {
                    drawUnit(item.unit, item.render, time);
                }

                drawEffects();
                drawOverlay();
            }

            function update(dt) {
                if (state.isPaused) return;

                const now = performance.now() / 1000;

                if (state.phase === "question") {
                    state.questionLeft = Math.max(0, state.questionEndsAt - now);
                    if (state.questionLeft <= 0) {
                        submitAnswer(-1, true);
                    }
                }

                if (state.phase === "transition" && now >= state.pendingNextTurnAt) {
                    startTurn();
                }

                if (state.anim) {
                    state.anim.t += dt;
                    const progress = clamp(state.anim.t / state.anim.duration, 0, 1);

                    if (state.anim.kind === "attack" && !state.anim.applied && progress >= state.anim.impactAt) {
                        state.anim.applied = true;
                        applyAttackImpact(state.anim);
                    }

                    if (progress >= 1) {
                        state.anim = null;
                        finishResolution();
                    }
                }

                updateEffects(dt);
                updateTimerUi();
            }

            function togglePause() {
                if (state.phase === "gameover") return;

                const now = performance.now() / 1000;
                if (!state.isPaused) {
                    state.isPaused = true;
                    state.pausedAt = now;
                    pauseBtn.text("Lanjut");
                    setMessage("Game dijeda.");
                    addLog("Battle dijeda.");
                    return;
                }

                const pausedDuration = now - state.pausedAt;
                state.isPaused = false;
                state.pausedAt = 0;

                if (state.phase === "question") {
                    state.questionEndsAt += pausedDuration;
                }
                if (state.phase === "transition") {
                    state.pendingNextTurnAt += pausedDuration;
                }

                pauseBtn.text("Pause");
                setMessage("Battle lanjut.");
                addLog("Battle dilanjutkan.");
            }

            pauseBtn.on("click", togglePause);

            $(window).on("keydown", (event) => {
                if (event.code === "KeyP" || event.code === "Space") {
                    event.preventDefault();
                    togglePause();
                    return;
                }

                if (event.code === "KeyR") resetGame();
                if (state.phase === "question") {
                    const map = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };
                    if (Object.prototype.hasOwnProperty.call(map, event.code)) {
                        submitAnswer(map[event.code], false);
                    }
                }
            });

            let last = performance.now();
            function loop(now) {
                const dt = Math.min((now - last) / 1000, 0.033);
                last = now;
                update(dt);
                draw(now / 1000);
                requestAnimationFrame(loop);
            }

            async function boot() {
                await loadQuestionBank();
                resetGame();
                requestAnimationFrame(loop);
            }

            boot();
        });
