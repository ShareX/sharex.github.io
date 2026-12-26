// Seasonal snow effect. To remove it, delete this file and its script tag in _layouts/default.html.
(function () {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    if (reducedMotion.matches || !ctx) {
        return;
    }

    const TAU = Math.PI * 2;
    const SPRITE_SIZE = 96;
    const MAX_FLAKES = 260;
    const AREA_PER_FLAKE = 7500;
    const MOUSE_RADIUS = 130;
    const FADE_IN_SECONDS = 1.5;

    let width = 0;
    let height = 0;
    let flakes = [];
    let elapsed = 0;
    let lastTime = 0;
    let lastScroll = window.scrollY;
    let mouseX = -9999;
    let mouseY = -9999;

    const random = (min, max) => min + Math.random() * (max - min);
    const wrap = (value, min, max) => min + (((value - min) % (max - min)) + (max - min)) % (max - min);

    function createSprite(draw) {
        const sprite = document.createElement("canvas");
        sprite.width = sprite.height = SPRITE_SIZE;
        const spriteCtx = sprite.getContext("2d");
        spriteCtx.translate(SPRITE_SIZE / 2, SPRITE_SIZE / 2);
        draw(spriteCtx, SPRITE_SIZE / 2);
        return sprite;
    }

    // Round flake, "core" is how much of the radius stays solid before it fades out.
    function createDot(core) {
        return createSprite((c, radius) => {
            const gradient = c.createRadialGradient(0, 0, 0, 0, 0, radius);
            gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
            gradient.addColorStop(core, "rgba(240, 247, 255, 0.85)");
            gradient.addColorStop(1, "rgba(215, 232, 255, 0)");
            c.fillStyle = gradient;
            c.fillRect(-radius, -radius, radius * 2, radius * 2);
        });
    }

    // Six armed crystal, each branch is [distance from center, length] relative to the arm.
    function createCrystal(branches, hexagon) {
        return createSprite((c, radius) => {
            const arm = radius * 0.82;
            c.strokeStyle = "#f4f9ff";
            c.lineWidth = 5;
            c.lineCap = "round";
            c.lineJoin = "round";
            c.shadowColor = "rgba(170, 210, 255, 0.9)";
            c.shadowBlur = 7;
            c.beginPath();

            for (let i = 0; i < 6; i++) {
                const angle = i * TAU / 6;
                const cos = Math.cos(angle);
                const sin = Math.sin(angle);
                c.moveTo(0, 0);
                c.lineTo(cos * arm, sin * arm);

                for (const [distance, length] of branches) {
                    for (const side of [-1, 1]) {
                        const branchAngle = angle + side * TAU / 6;
                        c.moveTo(cos * arm * distance, sin * arm * distance);
                        c.lineTo(cos * arm * distance + Math.cos(branchAngle) * arm * length,
                            sin * arm * distance + Math.sin(branchAngle) * arm * length);
                    }
                }
            }

            if (hexagon > 0) {
                for (let i = 0; i <= 6; i++) {
                    const angle = i * TAU / 6;
                    c[i ? "lineTo" : "moveTo"](Math.cos(angle) * arm * hexagon, Math.sin(angle) * arm * hexagon);
                }
            }

            c.stroke();
        });
    }

    const softDot = createDot(0.35);
    const blurryDot = createDot(0.05);
    const crystals = [
        createCrystal([[0.45, 0.32], [0.72, 0.2]], 0),
        createCrystal([[0.62, 0.3]], 0.34),
        createCrystal([[0.35, 0.2], [0.58, 0.28], [0.8, 0.15]], 0)
    ];

    function createFlake() {
        const kind = Math.random();
        const flake = {
            x: random(0, width),
            y: random(0, height),
            phase: random(0, TAU),
            swaySpeed: random(0.4, 1.1),
            angle: random(0, TAU),
            spin: 0,
            pushX: 0,
            pushY: 0
        };

        if (kind < 0.8) {
            // Small flakes, from far away to mid distance
            flake.depth = random(0.15, 0.7);
            flake.sprite = softDot;
            flake.size = 2 + flake.depth * 7;
            flake.alpha = 0.25 + flake.depth * 0.75;
        } else if (kind < 0.96) {
            // Rotating crystals
            flake.depth = random(0.5, 0.95);
            flake.sprite = crystals[Math.floor(random(0, crystals.length))];
            flake.size = 6 + flake.depth * 14;
            flake.alpha = 0.3 + flake.depth * 0.45;
            flake.spin = random(-0.9, 0.9);
        } else {
            // Out of focus flakes close to the camera
            flake.depth = random(1.1, 1.5);
            flake.sprite = blurryDot;
            flake.size = random(28, 60);
            flake.alpha = random(0.08, 0.16);
        }

        return flake;
    }

    function resize() {
        const newWidth = canvas.clientWidth;
        const newHeight = canvas.clientHeight;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);

        for (const flake of flakes) {
            flake.x *= newWidth / (width || newWidth);
            flake.y *= newHeight / (height || newHeight);
        }

        width = newWidth;
        height = newHeight;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

        const count = Math.min(MAX_FLAKES, Math.round(width * height / AREA_PER_FLAKE));
        flakes.length = Math.min(flakes.length, count);
        while (flakes.length < count) {
            flakes.push(createFlake());
        }
        flakes.sort((a, b) => a.depth - b.depth);
    }

    function update(flake, dt, wind, scroll) {
        const sway = Math.sin(elapsed * flake.swaySpeed + flake.phase) * 14;
        const dx = flake.x - mouseX;
        const dy = flake.y - mouseY;
        const distance = Math.hypot(dx, dy);

        // Cursor gently blows nearby flakes away
        if (distance > 0 && distance < MOUSE_RADIUS) {
            const force = (1 - distance / MOUSE_RADIUS) * 420 * flake.depth * dt;
            flake.pushX += dx / distance * force;
            flake.pushY += dy / distance * force;
        }

        const damping = Math.exp(-1.8 * dt);
        flake.pushX *= damping;
        flake.pushY *= damping;

        flake.x += ((wind + sway) * flake.depth + flake.pushX) * dt;
        flake.y += (18 + 62 * flake.depth + flake.pushY) * dt - scroll * flake.depth * 0.35;
        flake.angle += flake.spin * dt;

        flake.x = wrap(flake.x, -flake.size, width + flake.size);
        flake.y = wrap(flake.y, -flake.size, height + flake.size);
    }

    function draw(flake, fade) {
        const half = flake.size / 2;
        ctx.globalAlpha = flake.alpha * fade;

        if (flake.spin) {
            ctx.save();
            ctx.translate(flake.x, flake.y);
            ctx.rotate(flake.angle);
            ctx.drawImage(flake.sprite, -half, -half, flake.size, flake.size);
            ctx.restore();
        } else {
            ctx.drawImage(flake.sprite, flake.x - half, flake.y - half, flake.size, flake.size);
        }
    }

    function frame(time) {
        if (reducedMotion.matches) {
            canvas.remove();
            return;
        }

        // Limit the step, so flakes don't jump after returning from a background tab
        const dt = Math.min((time - (lastTime || time)) / 1000, 0.05);
        lastTime = time;
        elapsed += dt;

        const scroll = window.scrollY - lastScroll;
        lastScroll = window.scrollY;

        // Overlapping waves make the wind change direction and strength irregularly
        const wind = Math.sin(elapsed * 0.13) * 32 + Math.sin(elapsed * 0.37 + 1) * 16;
        const fade = Math.min(elapsed / FADE_IN_SECONDS, 1);

        ctx.clearRect(0, 0, width, height);
        for (const flake of flakes) {
            update(flake, dt, wind, scroll);
            draw(flake, fade);
        }

        requestAnimationFrame(frame);
    }

    canvas.setAttribute("aria-hidden", "true");
    // Stays under the navbar dropdowns (1000) and never blocks clicks
    canvas.style.cssText = "position: fixed; top: 0; left: 0; width: 100%; height: 100%; z-index: 999; pointer-events: none;";
    document.body.appendChild(canvas);

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", event => {
        if (event.pointerType === "mouse") {
            mouseX = event.clientX;
            mouseY = event.clientY;
        }
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => {
        mouseX = mouseY = -9999;
    });

    resize();
    requestAnimationFrame(frame);
})();