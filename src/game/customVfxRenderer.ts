import { GROUND_Y, Projectile } from './types';

/**
 * Hand-crafted pixel-art anime VFX renderers for every bespoke character projectile.
 * Each projectile has its own silhouette, animation curve, secondary motion, and impact style
 * so no two fighters share recolored copy-pasted energy balls or waves.
 */
export function drawCustomProjectile(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  rx: number,
  ry: number,
  dir: 1 | -1,
  t: number,
  ownerX: number,
  ownerY: number
): boolean {
  switch (p.kind) {
    case 'chakraClawRush': {
      // Triple extending golden Kurama chakra arms with black magatama wrist seals & ripping claw slashes!
      ctx.save();
      for (let arm = -1; arm <= 1; arm++) {
        const yOff = arm * 12;
        const cpX = (ownerX + rx) * 0.5;
        const cpY = ownerY - 30 + yOff * 1.2 + Math.sin(t * 0.55 + arm * 1.8) * 10;
        ctx.lineCap = 'round';
        // Outer fiery amber glow
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = arm === 0 ? 11 : 7;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(ownerX, ownerY - 28 + arm * 5);
        ctx.quadraticCurveTo(cpX, cpY, rx, ry + yOff * 0.55);
        ctx.stroke();
        // Golden chakra arm body
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = arm === 0 ? 7 : 4.5;
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.moveTo(ownerX, ownerY - 28 + arm * 5);
        ctx.quadraticCurveTo(cpX, cpY, rx, ry + yOff * 0.55);
        ctx.stroke();
        // White-hot inner core
        ctx.strokeStyle = '#fef9c3';
        ctx.lineWidth = arm === 0 ? 3 : 1.8;
        ctx.beginPath();
        ctx.moveTo(ownerX, ownerY - 28 + arm * 5);
        ctx.quadraticCurveTo(cpX, cpY, rx, ry + yOff * 0.55);
        ctx.stroke();
      }
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      // Black wrist seal cuff at hand base
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-10, -14, 5, 28);
      // Huge ripping golden-white claw arc blades
      ctx.globalCompositeOperation = 'lighter';
      for (let ci = -1; ci <= 1; ci++) {
        ctx.fillStyle = ci === 0 ? '#ffffff' : '#fef08a';
        ctx.beginPath();
        ctx.moveTo(-6, ci * 8 - 3);
        ctx.quadraticCurveTo(14, ci * 13, 30, ci * 11);
        ctx.quadraticCurveTo(14, ci * 8 + 4, -4, ci * 8 + 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-4, 0, 28, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'miniBijuuBomb': {
      // Swirling dense black Tailed Beast Bomb with orbiting positive/negative gold & violet chakra rings!
      ctx.save();
      ctx.translate(rx, ry);
      const explode = p.impactDone || p.frame >= p.maxLife - 10;
      const rad = explode ? 34 + (p.frame % 6) * 3 : 19 + Math.sin(t * 0.7) * 2.5;
      // Outer violet-magenta bloom
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createRadialGradient(0, 0, rad * 0.3, 0, 0, rad + 18);
      grad.addColorStop(0, '#c084fc');
      grad.addColorStop(0.55, '#7e22ce');
      grad.addColorStop(1, 'rgba(126,34,206,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rad + 18, 0, Math.PI * 2);
      ctx.fill();
      // Orbiting positive/negative chakra arcs
      ctx.save();
      ctx.rotate(t * 0.42);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, rad + 10, rad * 0.42, 0.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, rad + 10, rad * 0.42, -0.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      // Solid dense obsidian dark-matter core
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();
      // Rim highlight & swirling inner violet-white crackle
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, rad - 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(-rad * 0.25, -rad * 0.25, rad * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'planetaryRasengan': {
      // Giant swirling turquoise-gold central Rasengan + 3 tethered 3D-orbiting satellite Rasengans!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      // Back vortex shock ring
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 36 + Math.sin(t * 0.5) * 3, 0, Math.PI * 2);
      ctx.stroke();
      // Central giant glowing Rasengan
      const cGrad = ctx.createRadialGradient(0, 0, 3, 0, 0, 28);
      cGrad.addColorStop(0, '#ffffff');
      cGrad.addColorStop(0.4, '#fef08a');
      cGrad.addColorStop(0.75, '#38bdf8');
      cGrad.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      // Spinning chakra wind spirals on main sphere
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.2;
      for (let si = 0; si < 3; si++) {
        const a0 = t * 0.55 + (si * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, 17, a0, a0 + 1.5);
        ctx.stroke();
      }
      // 3 smaller orbiting Rasengans tethered by golden chakra ribbons!
      for (let oi = 0; oi < 3; oi++) {
        const ang = t * 0.42 + (oi * Math.PI * 2) / 3;
        const ox = Math.cos(ang) * 34;
        const oy = Math.sin(ang) * 22;
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(ox, oy);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(ox, oy, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(ox, oy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ox, oy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return true;
    }

    case 'kuramaRoar': {
      // Towering fiercely sculpted golden Nine-Tails Avatar head roaring with sonic beam rings!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      const u = Math.min(1, p.frame / Math.max(1, p.maxLife));
      const alpha = Math.max(0, 1 - u * 0.65);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      // Expanding sonic golden-amber shockwave rings
      for (let ri = 0; ri < 3; ri++) {
        const rr = 28 + ri * 22 + u * 86;
        ctx.strokeStyle = ri === 0 ? '#ffffff' : ri === 1 ? '#fde047' : '#f97316';
        ctx.lineWidth = ri === 0 ? 5 : 3.5;
        ctx.beginPath();
        ctx.arc(10, 0, rr, -1.25, 1.25);
        ctx.stroke();
      }
      // Radiant roaring mouth blast beam core
      const mouthGrad = ctx.createRadialGradient(34, 8, 4, 58, 8, 76);
      mouthGrad.addColorStop(0, '#ffffff');
      mouthGrad.addColorStop(0.35, '#fef08a');
      mouthGrad.addColorStop(0.7, 'rgba(249, 115, 22, 0.55)');
      mouthGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = mouthGrad;
      ctx.beginPath();
      ctx.arc(52, 8, 76, 0, Math.PI * 2);
      ctx.fill();
      // Towering golden Kurama fox skull silhouette (clean fierce anatomy!)
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.88;
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-42, 16);
      ctx.lineTo(-48, -32);
      ctx.lineTo(-56, -74); // swept-back left ear
      ctx.lineTo(-18, -36);
      ctx.lineTo(14, -76); // swept-back right ear
      ctx.lineTo(28, -34);
      ctx.lineTo(66, -12); // sharp upper fox snout
      ctx.lineTo(30, 8);
      ctx.lineTo(64, 30); // wide roaring lower jaw
      ctx.lineTo(18, 42);
      ctx.lineTo(-34, 36);
      ctx.closePath();
      ctx.fill();
      // Bright yellow-gold face planes
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(-26, -24);
      ctx.lineTo(-46, -64);
      ctx.lineTo(-12, -26);
      ctx.lineTo(12, -62);
      ctx.lineTo(22, -24);
      ctx.lineTo(54, -8);
      ctx.lineTo(22, 2);
      ctx.lineTo(-22, 16);
      ctx.closePath();
      ctx.fill();
      // Sharp obsidian outline & whisker seals
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      // Glowing crimson-white Kurama slit eyes
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.moveTo(4, -22);
      ctx.lineTo(24, -18);
      ctx.lineTo(20, -11);
      ctx.lineTo(4, -15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(10, -19, 9, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(14, -18, 2, 4);
      // White roaring fangs
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(40, -1); ctx.lineTo(45, 9); ctx.lineTo(50, -3);
      ctx.moveTo(46, 19); ctx.lineTo(50, 9); ctx.lineTo(55, 22);
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'igrisCrimsonSlash': {
      // Sweeping crimson or shadow-purple crescent wave from Igris!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(-10, 0, 26, -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = p.brightColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(-8, 0, 24, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'waterDragon': {
      // Sinuous Water Breathing dragon serpent with foam crest and glowing cyan eyes
      ctx.save();
      for (let seg = 6; seg >= 0; seg--) {
        const sx = rx - dir * seg * 10;
        const sy = ry + Math.sin(t * 0.28 - seg * 0.72) * 10;
        const rad = Math.max(4, 15 - seg * 1.4);
        ctx.fillStyle = seg % 2 === 0 ? '#0284c7' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(sx, sy - rad * 0.35, Math.max(2, rad * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      // Sculpted dragon head at front
      const hx = rx + dir * 8;
      const hy = ry + Math.sin(t * 0.28) * 10;
      ctx.translate(hx, hy);
      ctx.scale(dir, 1);
      ctx.fillStyle = '#0369a1';
      ctx.beginPath();
      ctx.moveTo(-10, -12);
      ctx.lineTo(14, -7);
      ctx.lineTo(22, 0);
      ctx.lineTo(14, 9);
      ctx.lineTo(-10, 11);
      ctx.closePath();
      ctx.fill();
      // Crest horns & teeth
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(-8, -11);
      ctx.lineTo(-18, -22);
      ctx.lineTo(-2, -11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, -5, 5, 3);
      ctx.fillRect(8, 3, 4, 3);
      ctx.fillRect(13, 2, 3, 3);
      ctx.restore();
      return true;
    }

    case 'sunWheel': {
      // Hinokami Kagura blazing spinning fire-katana wheel with ember halo
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(t * 0.42 * dir);
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#fef08a';
        ctx.beginPath();
        ctx.moveTo(14, -4);
        ctx.quadraticCurveTo(30, -12, 34, 2);
        ctx.quadraticCurveTo(22, 8, 12, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = '#fffbeb';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'thunderSpear': {
      // Levi's explosive harpoon rocket with taut ODM wire & ticking blast fuse
      ctx.save();
      const stuck = p.impactDone;
      // Thin steel cable trailing back to Levi
      if (!stuck) {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ownerX, ownerY - 26);
        ctx.lineTo(rx - dir * 16, ry);
        ctx.stroke();
      }
      if (p.frame >= 18) {
        // Delayed explosion flash!
        const u = Math.min(1, (p.frame - 18) / 10);
        const rad = 18 + u * 54;
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#f97316';
        ctx.globalAlpha = 1 - u * 0.65;
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(rx, ry, rad * 0.55, 0, Math.PI * 2);
        ctx.fill();
        // Jagged shock spikes
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4 + 0.2;
          ctx.beginPath();
          ctx.moveTo(rx + Math.cos(ang) * (rad * 0.35), ry + Math.sin(ang) * (rad * 0.35));
          ctx.lineTo(rx + Math.cos(ang) * (rad * 1.15), ry + Math.sin(ang) * (rad * 1.15));
          ctx.stroke();
        }
      } else {
        ctx.translate(rx, ry);
        ctx.scale(dir, 1);
        // Rocket body
        ctx.fillStyle = '#475569';
        ctx.fillRect(-16, -3, 28, 6);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-12, -2, 18, 2);
        // Spear tip
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(12, -5);
        ctx.lineTo(24, 0);
        ctx.lineTo(12, 5);
        ctx.closePath();
        ctx.fill();
        // Glowing fuse ring (pulses faster near blast)
        const pulse = Math.sin(t * 0.9) > 0;
        ctx.fillStyle = stuck && pulse ? '#ffffff' : '#facc15';
        ctx.fillRect(-4, -5, 7, 10);
        if (!stuck) {
          // Exhaust steam & yellow flame
          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.moveTo(-16, -4);
          ctx.lineTo(-30 - (t % 6), 0);
          ctx.lineTo(-16, 4);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
      return true;
    }

    case 'odmSlashArc': {
      // Twin parallel ultrahard steel arcs with steam-jet streaks
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.translate(i * -10, i * 10 - 5);
        ctx.rotate(i === 0 ? -0.35 : 0.35);
        ctx.strokeStyle = i === 0 ? '#14b8a6' : '#38bdf8';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, 26, -0.95, 0.95);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 27, -0.85, 0.85);
        ctx.stroke();
        ctx.restore();
      }
      // Steam jet trail
      ctx.fillStyle = 'rgba(241,245,249,0.55)';
      ctx.fillRect(-34, -8, 16, 4);
      ctx.fillRect(-40, 4, 20, 4);
      ctx.restore();
      return true;
    }

    case 'chainSpear': {
      // Toji's Inverted Spear of Heaven tethered by animated linked steel chains
      ctx.save();
      const startX = ownerX + dir * 6;
      const startY = ownerY - 26;
      const dx = rx - startX;
      const dy = ry - startY;
      const dist = Math.hypot(dx, dy);
      const links = Math.max(4, Math.floor(dist / 8));
      const isCrimson = p.color === '#ef4444';
      for (let i = 0; i < links; i++) {
        const u = i / links;
        const lx = startX + dx * u;
        const ly = startY + dy * u + Math.sin(u * Math.PI * 2 + t * 0.4) * 2;
        ctx.strokeStyle = i % 2 === 0 ? p.color : p.brightColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(lx, ly, 4, 2.2, Math.atan2(dy, dx), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      // Black-edged jagged spearhead (Inverted Spear of Heaven!)
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-14, -4, 14, 8);
      ctx.fillStyle = isCrimson ? '#ef4444' : p.brightColor;
      ctx.fillRect(-12, -2, 10, 4);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(22, 0);
      ctx.lineTo(0, 10);
      ctx.lineTo(4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = isCrimson ? '#7f1d1d' : '#0f172a';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(-10, -14);
      ctx.lineTo(-4, -3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'seriousShockCone': {
      // Saitama's ZERO-magic pure white air-pressure shock cone & flying gravel
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      const grow = Math.min(1, p.frame / 10);
      for (let r = 0; r < 3; r++) {
        const xOff = -r * 18;
        const radY = (20 + r * 14) * (0.65 + grow * 0.55);
        ctx.strokeStyle = r === 0 ? '#ffffff' : 'rgba(241,245,249,0.75)';
        ctx.lineWidth = r === 0 ? 5 : 3 - r * 0.6;
        ctx.beginPath();
        ctx.ellipse(xOff, 0, 8 + r * 4, radY, 0, -Math.PI * 0.72, Math.PI * 0.72);
        ctx.stroke();
      }
      // Horizontal wind-shear streaks
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(-46, -24, 52, 2);
      ctx.fillRect(-52, 0, 62, 3);
      ctx.fillRect(-42, 22, 48, 2);
      // Dark flying rubble chunks
      ctx.fillStyle = '#292524';
      ctx.fillRect(-10 - (t % 12), -18, 5, 5);
      ctx.fillRect(-26, 12 + (t % 6), 6, 4);
      ctx.fillRect(6, -8, 4, 4);
      ctx.restore();
      return true;
    }

    case 'brolyOrbBurst': {
      // Growing, jagged, unstable emerald ki boulder crackling with green lightning
      ctx.save();
      ctx.translate(rx, ry);
      const rad = Math.min(44, 16 + p.frame * 0.9);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 1.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = (i * Math.PI * 2) / 10 + t * 0.16;
        const rr = rad * (i % 2 === 0 ? 1.08 : 0.82);
        if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f0fdf4';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.5, 0, Math.PI * 2);
      ctx.fill();
      // Jagged outer lightning arcs
      ctx.strokeStyle = '#dcfce7';
      ctx.lineWidth = 2;
      for (let a = 0; a < 3; a++) {
        const ang = t * 0.25 + a * 2.1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * rad * 0.6, Math.sin(ang) * rad * 0.6);
        ctx.lineTo(Math.cos(ang + 0.25) * rad * 1.15, Math.sin(ang + 0.25) * rad * 1.15);
        ctx.lineTo(Math.cos(ang - 0.1) * rad * 1.45, Math.sin(ang - 0.1) * rad * 1.45);
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'kurohitsugi': {
      // Aizen Hado #90 Black Coffin: obsidian monolith slams shut then skewers inward!
      ctx.save();
      const closeU = Math.min(1, p.frame / 14);
      const halfW = 36 - closeU * 6;
      const boxH = 88 * Math.min(1, p.frame / 8);
      const topY = GROUND_Y - boxH;
      // Dark monolith body
      ctx.fillStyle = '#090218';
      ctx.fillRect(rx - halfW, topY, halfW * 2, boxH);
      // Glowing violet edges & cross seal
      ctx.strokeStyle = p.frame >= 18 ? '#ffffff' : '#a855f7';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(rx - halfW, topY, halfW * 2, boxH);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rx, topY + 6);
      ctx.lineTo(rx, GROUND_Y - 6);
      ctx.moveTo(rx - halfW + 6, topY + boxH * 0.42);
      ctx.lineTo(rx + halfW - 6, topY + boxH * 0.42);
      ctx.stroke();
      // Violet piercing spears skewering the box after frame 18!
      if (p.frame >= 16) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 3;
        for (let k = 0; k < 4; k++) {
          const sy = topY + 14 + k * 18;
          ctx.beginPath();
          ctx.moveTo(rx - halfW - 18, sy - 6);
          ctx.lineTo(rx + halfW + 18, sy + 6);
          ctx.stroke();
        }
      }
      ctx.restore();
      return true;
    }

    case 'kyokaShatter': {
      // Floating diamond mirror glass shards hovering then shattering diagonally
      ctx.save();
      const shatterU = p.frame < 12 ? 0 : Math.min(1, (p.frame - 12) / 14);
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 + 0.2;
        const dist = 10 + i * 4 + shatterU * 38;
        const sx = rx + Math.cos(ang) * dist;
        const sy = GROUND_Y - 38 + Math.sin(ang) * (dist * 0.65);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(ang + shatterU * 1.4);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(192,132,252,0.85)' : 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(6, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#581c87';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      return true;
    }

    case 'dharmaSlash': {
      // Mahoraga golden spinning Dharma Wheel flying alongside positive-energy blade crescent
      ctx.save();
      ctx.translate(rx, ry);
      ctx.save();
      ctx.rotate(t * 0.35 * dir);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * 24, Math.sin(ang) * 24);
        ctx.stroke();
      }
      ctx.restore();
      ctx.scale(dir, 1);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(-6, 0, 28, -1.0, 1.0);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'chidoriBolt': {
      // Sasuke jagged horizontal lightning spear snapping directly from his outstretched arm!
      // Honors p.color so Base Chidori glows electric cyan while Onyx Chidori crackles violet-white.
      ctx.save();
      const startX = ownerX + dir * 10;
      const startY = ownerY - 28;
      const segs = 9;
      const boltColor = p.color || '#38bdf8';
      const coreColor = p.brightColor || '#ffffff';
      ctx.globalCompositeOperation = 'lighter';
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? boltColor : coreColor;
        ctx.lineWidth = pass === 0 ? 7 : 2.5;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        for (let i = 1; i <= segs; i++) {
          const u = i / segs;
          const jitter = i === segs ? 0 : Math.sin(t * 1.9 + i * 3.7 + pass) * 11;
          ctx.lineTo(startX + (rx - startX) * u, startY + (ry - startY) * u + jitter);
        }
        ctx.stroke();
      }
      // Blazing Chidori chirp sphere at front tip
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.arc(rx, ry, 10 + Math.sin(t * 1.2) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = boltColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'rubberWhip': {
      // Luffy elastic coiled arm tethered to shoulder ending in inflated Haki fist!
      ctx.save();
      const sx = ownerX + dir * 6;
      const sy = ownerY - 28;
      const rimColor = p.brightColor || '#ef4444';
      const fistColor = p.color || '#18181b';
      // Stretched rubber skin arm
      ctx.strokeStyle = '#f5c29b';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(rx - dir * 10, ry);
      ctx.stroke();
      ctx.strokeStyle = fistColor;
      ctx.lineWidth = 3;
      ctx.stroke();
      // Inflated Armament Haki fist at tip
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.fillStyle = fistColor;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#52525b';
      ctx.fillRect(2, -10, 10, 5);
      ctx.fillRect(4, -2, 10, 5);
      ctx.fillRect(2, 6, 9, 5);
      ctx.restore();
      return true;
    }

    case 'baryonClaw': {
      // Naruto glowing triple Kurama fox-chakra claw rake!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      const outer = p.color || '#f97316';
      const inner = p.brightColor || '#fef08a';
      for (let c = -1; c <= 1; c++) {
        ctx.strokeStyle = c === 0 ? inner : outer;
        ctx.lineWidth = c === 0 ? 7 : 5;
        ctx.beginPath();
        ctx.moveTo(-28, c * 14 - 8);
        ctx.quadraticCurveTo(4, c * 10 - 16, 28, c * 12 + 4);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'sukunaDismantle': {
      // Sukuna snapping '#' invisible razor grid cuts right over the enemy!
      ctx.save();
      ctx.translate(rx, ry);
      const flash = p.frame < 10 ? 1 : Math.max(0, 1 - (p.frame - 10) / 14);
      ctx.globalAlpha = flash;
      // Outer dark slash rim + razor white inner line
      const lines: [number, number, number, number][] = [
        [-32, -22, 32, -6],
        [-34, 8, 34, 20],
        [-14, -36, -4, 34],
        [10, -34, 20, 32],
      ];
      for (const [x1, y1, x2, y2] of lines) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'kiVolley': {
      // Vegeta's spiraling Prince ki orb with crackling Saiyan halo
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = p.color || '#c084fc';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.brightColor || '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-18 * dir, -2);
      ctx.lineTo(-4 * dir, 0);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'katanaRush': {
      // Yuta's clean pink-white cursed katana dash-slash leaving drifting petals
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(-8, 0, 34, -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#fdf2f8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(-6, 0, 34, -0.88, 0.88);
      ctx.stroke();
      // Floating pink cursed sparks
      ctx.fillStyle = '#fbcfe8';
      ctx.fillRect(-20, -16 + (t % 6), 4, 4);
      ctx.fillRect(-28, 12 - (t % 5), 4, 3);
      ctx.fillRect(-10, 18, 3, 3);
      ctx.restore();
      return true;
    }

    case 'dragonTwister': {
      // Zoro's towering spiraling emerald tornado column cutting upward!
      ctx.save();
      ctx.translate(rx, GROUND_Y);
      for (let tier = 0; tier < 6; tier++) {
        const yOff = -10 - tier * 15;
        const radX = 10 + tier * 5.2;
        const sway = Math.sin(t * 0.35 + tier * 1.1) * 5;
        ctx.strokeStyle = tier % 2 === 0 ? '#16a34a' : '#86efac';
        ctx.lineWidth = tier === 5 ? 4.5 : 3;
        ctx.beginPath();
        ctx.ellipse(sway, yOff, radX, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Razor wind blade slashes spinning around the funnel
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-24, -40);
      ctx.lineTo(24, -56);
      ctx.moveTo(-28, -22);
      ctx.lineTo(26, -10);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'playfulCloud': {
      // Toji's spinning crimson three-section staff bouncing forward!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(t * 0.55 * dir);
      for (let s = -1; s <= 1; s++) {
        ctx.save();
        ctx.translate(s * 14, s === 0 ? -4 : 4);
        ctx.rotate(s * 0.5);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-8, -3, 16, 6);
        ctx.fillStyle = '#fecaca';
        ctx.fillRect(-6, -1.5, 12, 2);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-9, -4, 3, 8);
        ctx.fillRect(6, -4, 3, 8);
        ctx.restore();
      }
      ctx.restore();
      return true;
    }

    case 'fluxDragon': {
      // Tanjiro's Constant Flux: intertwining cyan Water + orange Hinokami Fire spiral!
      ctx.save();
      for (let seg = 6; seg >= 0; seg--) {
        const sx = rx - dir * seg * 9;
        const wave = Math.sin(t * 0.36 - seg * 0.7) * 14;
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(sx, ry + wave, Math.max(4, 12 - seg), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(sx, ry - wave, Math.max(4, 12 - seg), 0, Math.PI * 2);
        ctx.fill();
        if (seg < 3) {
          ctx.fillStyle = '#fef9c3';
          ctx.beginPath();
          ctx.arc(sx + dir * 4, ry, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      return true;
    }

    case 'consecFists': {
      // Saitama's rapid afterimage air-fist barrage (zero magic!)
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      for (let i = 0; i < 4; i++) {
        const fx = -20 + i * 11 + ((t + i * 3) % 6);
        const fy = Math.sin(i * 2.1 + t * 0.4) * 16;
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fx - 18, fy);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(fx, fy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(fx - 5, fy - 4, 8, 8);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(fx + 3, fy, 11, -0.7, 0.7);
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'adaptCharge': {
      // Mahoraga's armored golden wedge smashing forward & tearing floor rubble
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.lineTo(-18, -32);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-18, 32);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 3;
      ctx.stroke();
      // Spinning small wheel core inside wedge
      ctx.rotate(t * 0.35);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'yoyoArc': {
      // Killua's heavy 50kg alloy yo-yo tethered by an electric wire swinging wide!
      ctx.save();
      const sx = ownerX + dir * 6;
      const sy = ownerY - 26;
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + rx) / 2, (sy + ry) / 2 - 14, rx, ry);
      ctx.stroke();
      ctx.translate(rx, ry);
      ctx.rotate(t * 0.65 * dir);
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-10, -2, 20, 4);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'lightningPalm': {
      // Killua's close-range paralyzing electric shock burst
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#38bdf8';
      ctx.globalAlpha = Math.max(0.25, 1 - p.frame / 18);
      ctx.beginPath();
      ctx.arc(0, 0, 22 + p.frame * 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3 + t * 0.35;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang + 0.18) * 18, Math.sin(ang + 0.18) * 18);
        ctx.lineTo(Math.cos(ang) * 34, Math.sin(ang) * 34);
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'daggerRecall': {
      // Jinwoo's Kamish's Wrath twin obsidian-violet shadow daggers spinning out & back
      ctx.save();
      const sx = ownerX + dir * 4;
      const sy = ownerY - 26;
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(rx, ry);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.translate(rx, ry);
      ctx.rotate(t * 0.72 * dir);
      for (const flip of [-1, 1]) {
        ctx.save();
        ctx.scale(flip, 1);
        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(22, 0);
        ctx.lineTo(6, 7);
        ctx.lineTo(-4, 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      return true;
    }

    case 'flameRing': {
      // Rengoku's Blooming Flame Undulation: spinning blazing ring shielding Rengoku!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      ctx.rotate(t * 0.28 * dir);
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 4);
        ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#fb923c';
        ctx.beginPath();
        ctx.moveTo(34, -4);
        ctx.quadraticCurveTo(54, -10, 56, 4);
        ctx.quadraticCurveTo(42, 10, 34, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return true;
    }

    case 'flameDragon': {
      // Rengoku's 9th Form: colossal roaring crimson-gold serpentine Flame Dragon!
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let seg = 8; seg >= 0; seg--) {
        const sx = rx - dir * seg * 12;
        const sy = ry + Math.sin(t * 0.3 - seg * 0.65) * 14;
        const rad = Math.max(6, 22 - seg * 1.7);
        ctx.fillStyle = seg % 2 === 0 ? '#dc2626' : '#f97316';
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(sx, sy - rad * 0.25, rad * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
      // Roaring horned dragon skull at head
      ctx.translate(rx + dir * 14, ry + Math.sin(t * 0.3) * 14);
      ctx.scale(dir, 1);
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.moveTo(-14, -18);
      ctx.lineTo(22, -10);
      ctx.lineTo(30, 0);
      ctx.lineTo(20, 12);
      ctx.lineTo(-14, 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.moveTo(-10, -16);
      ctx.lineTo(-28, -32);
      ctx.lineTo(0, -16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, -8, 6, 4);
      ctx.fillRect(10, 4, 5, 4);
      ctx.restore();
      return true;
    }

    case 'cruelSun': {
      // Escanor's hovering blazing miniature sun radiating corona flares!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 1 + Math.sin(t * 0.28) * 0.08;
      const rad = Math.min(44, (22 + p.frame * 0.25) * pulse);
      ctx.fillStyle = 'rgba(234, 88, 12, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.35, 0, Math.PI * 2);
      ctx.fill();
      // Rotating solar corona spikes
      ctx.rotate(t * 0.08);
      for (let i = 0; i < 10; i++) {
        const ang = (i * Math.PI * 2) / 10;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#fb923c';
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang - 0.14) * rad * 0.9, Math.sin(ang - 0.14) * rad * 0.9);
        ctx.lineTo(Math.cos(ang) * rad * 1.45, Math.sin(ang) * rad * 1.45);
        ctx.lineTo(Math.cos(ang + 0.14) * rad * 0.9, Math.sin(ang + 0.14) * rad * 0.9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      return true;
    }

    case 'rhittaCleave': {
      // Escanor's colossal golden Divine Axe Rhitta ground-shattering cleave!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(-18, 0, 48, -1.1, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(-16, 0, 48, -1.0, 0.88);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Giant golden axe head silhouette cutting through!
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(6, -34);
      ctx.quadraticCurveTo(36, -12, 24, 24);
      ctx.lineTo(4, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'cursedSwarm': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      for (let i = 0; i < 4; i++) {
        const ox = -i * 9 + Math.sin(t * 0.4 + i) * 3;
        const oy = (i % 2 === 0 ? -4 : 3) + Math.cos(t * 0.35 + i) * 2;
        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.arc(ox, oy, 7 - i * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = i % 2 === 0 ? '#6b21a8' : '#312e81';
        ctx.beginPath();
        ctx.arc(ox + 1, oy - 1, 4.5 - i * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(ox + 1, oy - 2, 2, 2);
      }
      ctx.restore();
      return true;
    }

    case 'centipedeTrap': {
      ctx.save();
      ctx.translate(rx, ry);
      for (let i = 0; i < 5; i++) {
        const ox = (i - 2) * 7;
        const h = 14 + Math.sin(t * 0.35 + i * 1.1) * 10;
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ox, 12);
        ctx.lineTo(ox + (i % 2 === 0 ? 4 : -4), -h);
        ctx.stroke();
        ctx.strokeStyle = i % 2 === 0 ? '#9333ea' : '#581c87';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(ox - 1, -h - 2, 2, 2);
      }
      ctx.restore();
      return true;
    }

    case 'gravityCrush': {
      ctx.save();
      ctx.translate(rx, ry);
      const r = 34 + Math.sin(t * 0.3) * 8;
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#581c87';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.7, r * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(126, 34, 206, 0.28)';
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'ganeshaStomp': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26 + p.frame * 1.4, 9 + p.frame * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'cursedBarrage': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.arc(1, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(1, -1.5, 2.5, 2);
      ctx.restore();
      return true;
    }

    case 'maximumUzumaki': {
      // Giant black spiral orb + screen-wide dark crimson-purple Uzumaki beam!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      // Swirling spiral core
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 5; a += 0.35) {
        const rr = a * 1.45;
        const sx = Math.cos(a + t * 0.25) * rr;
        const sy = Math.sin(a + t * 0.25) * rr;
        if (a === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      // Massive piercing Uzumaki beam trail
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(220, 38, 38, 0.55)';
      ctx.fillRect(-60, -14, 150, 28);
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(-50, -5, 136, 10);
      ctx.restore();
      return true;
    }

    case 'miniUzumaki': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 13, -1.2, 1.2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(3, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'barrierShatter': {
      // Shattering geometric barrier shards radiating outward!
      ctx.save();
      ctx.translate(rx, ry);
      const rad = 22 + p.frame * 3.8;
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#e9d5ff';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI * 2) / 8 + t * 0.04;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * (rad * 0.65), Math.sin(ang) * (rad * 0.65));
        ctx.lineTo(Math.cos(ang) * (rad * 1.15), Math.sin(ang) * (rad * 1.15));
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'jogoFireBlast': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(2, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'jogoMeteor': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.fillStyle = '#292524';
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-4, -3, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(234,88,12,0.55)';
      ctx.beginPath();
      ctx.moveTo(-16, -8);
      ctx.lineTo(-4, -38);
      ctx.lineTo(14, -10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'hanamiRoots': {
      ctx.save();
      ctx.translate(rx, ry);
      for (let i = -2; i <= 2; i++) {
        const ox = i * 6;
        const h = 24 + (2 - Math.abs(i)) * 10;
        ctx.strokeStyle = '#3f2e1d';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ox, 10);
        ctx.lineTo(ox + i * 2, -h);
        ctx.stroke();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'mahitoBladeDash': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(-8, 0, 24, -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'mahitoBodyRepel': {
      // Surging wave of transfigured souls & elongated claws rushing forward!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      // Dark violet energy wake
      ctx.fillStyle = 'rgba(88, 28, 135, 0.58)';
      ctx.beginPath();
      ctx.ellipse(-8, 0, 34, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      // Jagged claw tendrils trailing behind
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 3;
      for (let i = -2; i <= 2; i++) {
        const yOff = i * 7;
        const wave = Math.sin(t * 0.45 + i * 1.4) * 5;
        ctx.beginPath();
        ctx.moveTo(-34, yOff);
        ctx.quadraticCurveTo(-12, yOff + wave, 18 - Math.abs(i) * 4, yOff * 0.65);
        ctx.stroke();
      }
      // Distorted glowing transfigured soul masks
      for (let s = 0; s < 3; s++) {
        const sx = 12 - s * 16;
        const sy = (s === 1 ? -9 : s === 2 ? 9 : 0) + Math.sin(t * 0.3 + s) * 2.5;
        ctx.fillStyle = s === 0 ? '#fdf4ff' : '#d8b4fe';
        ctx.beginPath();
        ctx.arc(sx, sy, s === 0 ? 11 : 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f0618';
        ctx.fillRect(sx - 4, sy - 3, 2.5, 3);
        ctx.fillRect(sx + 1.5, sy - 3, 2.5, 3);
        ctx.fillRect(sx - 3, sy + 2.5, 6, 3.5);
      }
      // Bright leading soul-shock arc
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#f5d0fe';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(8, 0, 22, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'juubiLightningBeam': {
      // Ten-Tails Madara's sweeping Yin-Release purple-white lightning beam!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#9333ea';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(-120, 0);
      ctx.lineTo(120, 0);
      ctx.stroke();
      ctx.strokeStyle = '#f5d0fe';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-120, 0);
      for (let x = -100; x <= 120; x += 22) {
        ctx.lineTo(x, ((Math.sin(t * 0.9 + x * 0.25) > 0 ? 1 : -1) * 9));
      }
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(118, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'susanooPurpleSlash': {
      // Giant purple Susanoo-Cloaked Kurama sword crescent!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#7e22ce';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(-18, 0, 42, -1.1, 1.1);
      ctx.stroke();
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(-15, 0, 40, -1.0, 1.0);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'ashBone': {
      // Kaguya's All-Killing Ash Bone spear — deadly crumbling grey-white bone spike!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-16, -3.5, 28, 7);
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(-18, -5);
      ctx.lineTo(22, 0);
      ctx.lineTo(-18, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-10, -1.8, 22, 2.2);
      // Crumbling ash trail
      ctx.fillStyle = '#64748b';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(-24 - i * 6, Math.sin(t * 0.4 + i) * 5, 3, 3);
      }
      ctx.restore();
      return true;
    }

    case 'byakuganPulse': {
      // Expanding translucent pearl-white & lavender chakra shockwave ring!
      const prog = 1 - p.life / Math.max(1, p.maxLife);
      const rad = 20 + prog * 68;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(233, 213, 255, ${1 - prog * 0.65})`;
      ctx.lineWidth = 9 - prog * 4;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'hairNeedle': {
      // Hardened white Kaguya hair needle volley!
      ctx.save();
      ctx.translate(rx, ry);
      const ang = Math.atan2(p.vy, p.vx || dir);
      ctx.rotate(ang);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-12, -2, 20, 4);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-10, -2.5);
      ctx.lineTo(14, 0);
      ctx.lineTo(-10, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'vacuumFists': {
      // Eighty Gods Vacuum Attack: massive glowing violet-white chakra fist!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(244, 63, 94, 0.42)';
      ctx.beginPath();
      ctx.ellipse(-4, 0, 28, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e9d5ff';
      ctx.beginPath();
      ctx.roundRect(-14, -13, 30, 26, 7);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-8, -9, 18, 18, 5);
      ctx.fill();
      // Knuckle lines
      ctx.strokeStyle = '#581c87';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, -11); ctx.lineTo(8, 11);
      ctx.moveTo(12, -5); ctx.lineTo(16, -5);
      ctx.moveTo(12, 1); ctx.lineTo(16, 1);
      ctx.moveTo(12, 7); ctx.lineTo(16, 7);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'iceWorldPrison': {
      // Jagged cyan-white ice crystal spikes erupting from the floor!
      ctx.save();
      ctx.translate(rx, ry);
      for (let i = -3; i <= 3; i++) {
        const ox = i * 16;
        const h = 44 + (3 - Math.abs(i)) * 12;
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.moveTo(ox - 8, 22);
        ctx.lineTo(ox, 22 - h);
        ctx.lineTo(ox + 8, 22);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.moveTo(ox - 3, 22);
        ctx.lineTo(ox, 22 - h + 4);
        ctx.lineTo(ox + 4, 22);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      return true;
    }

    case 'lavaWorldEruption': {
      // Erupting molten magma pillars tearing upward!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = -2; i <= 2; i++) {
        const ox = i * 24;
        const h = 58 + ((i + 4) % 3) * 18 + Math.sin(t * 0.6 + i) * 8;
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(ox - 9, 26 - h, 18, h);
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(ox - 5, 26 - h + 4, 10, h - 4);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(ox - 2, 26 - h + 10, 4, h - 10);
      }
      ctx.restore();
      return true;
    }

    case 'kaguyaGravityCrush': {
      // Heavy purple gravity field pinning enemies to the floor!
      ctx.save();
      ctx.translate(rx, ry);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 12, 110, 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = -4; i <= 4; i++) {
        const ax = i * 24;
        ctx.strokeStyle = '#a855f7';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ax, -70 + ((t * 4 + i * 11) % 60));
        ctx.lineTo(ax, -50 + ((t * 4 + i * 11) % 60));
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'godTreeRoots': {
      // Colossal wooden God Tree roots crushing from both sides of the arena!
      ctx.save();
      ctx.translate(rx, ry);
      for (const side of [-1, 1]) {
        ctx.strokeStyle = '#365314';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(side * 190, 24);
        ctx.quadraticCurveTo(side * 85, -36 + Math.sin(t * 0.25) * 8, side * 12, 4);
        ctx.stroke();
        ctx.strokeStyle = '#84cc16';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(side * 186, 20);
        ctx.quadraticCurveTo(side * 85, -30 + Math.sin(t * 0.25) * 8, side * 14, 2);
        ctx.stroke();
      }
      // Drained green chakra orbs
      ctx.fillStyle = '#bef264';
      for (let i = 0; i < 6; i++) {
        const ang = t * 0.2 + i * 1.04;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 44, Math.sin(ang) * 18, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return true;
    }

    case 'expansiveTso': {
      // Colossal black-and-red expanding Truth-Seeking Orb!
      const prog = Math.min(1, 1 - p.life / Math.max(1, p.maxLife));
      const rad = Math.max(24, Math.min(138, 28 + prog * 110));
      ctx.save();
      ctx.translate(rx, ry);
      // Swirling red halo
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(220, 38, 38, 0.42)';
      ctx.beginPath();
      ctx.arc(0, 0, rad + 12 + Math.sin(t * 0.35) * 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      // Abyssal pitch-black core sphere
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();
      // Jagged crimson-white inner energy arcs
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, rad - 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fecaca';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = t * 0.14 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.72, a, a + 0.85);
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'almightyPush':
    case 'superAlmightyPush': {
      const isSuper = p.kind === 'superAlmightyPush';
      const prog = Math.min(1, 1 - p.life / Math.max(1, p.maxLife));
      const maxR = isSuper ? 220 : 108;
      const rad = 16 + prog * maxR;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalAlpha = Math.max(0, 1 - prog * 0.85);
      ctx.strokeStyle = isSuper ? '#f3e8ff' : '#e9d5ff';
      ctx.lineWidth = isSuper ? 10 : 6;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = isSuper ? 18 : 10;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = isSuper ? 'rgba(168, 85, 247, 0.25)' : 'rgba(192, 132, 252, 0.2)';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'universalPull': {
      const prog = Math.min(1, 1 - p.life / Math.max(1, p.maxLife));
      const rad = Math.max(12, 82 * (1 - prog * 0.65));
      ctx.save();
      ctx.translate(rx, ry);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#f3e8ff';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = t * 0.25 + (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (rad + 14), Math.sin(a) * (rad + 14));
        ctx.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'multiHeadedDog':
    case 'animalRhinoCharge': {
      const dir = p.vx >= 0 ? 1 : -1;
      const isRhino = p.kind === 'animalRhinoCharge';
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      if (isRhino) {
        ctx.fillStyle = '#57534e';
        ctx.beginPath();
        ctx.roundRect(-28, -18, 52, 34, 8);
        ctx.fill();
        ctx.fillStyle = '#78716c';
        ctx.beginPath();
        ctx.arc(24, -4, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(30, -8);
        ctx.lineTo(50, -24);
        ctx.lineTo(36, 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(26, -8, 5, 4);
      } else {
        ctx.fillStyle = '#4c1d95';
        ctx.beginPath();
        ctx.roundRect(-24, -14, 42, 26, 7);
        ctx.fill();
        ctx.fillStyle = '#6b21a8';
        ctx.beginPath();
        ctx.arc(18, -12, 11, 0, Math.PI * 2);
        ctx.arc(22, 4, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e9d5ff';
        ctx.fillRect(19, -15, 4, 3);
        ctx.fillRect(23, 1, 4, 3);
        ctx.strokeStyle = '#d8b4fe';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-22, -6);
        ctx.lineTo(-34, -14 + Math.sin(t * 0.5) * 6);
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'chakraRodCombo': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 6;
      for (let i = 0; i < 4; i++) {
        const ang = -0.6 + i * 0.4 + Math.sin(t * 0.35 + i) * 0.12;
        ctx.beginPath();
        ctx.moveTo(-24 * Math.cos(ang), -24 * Math.sin(ang));
        ctx.lineTo(30 * Math.cos(ang), 30 * Math.sin(ang));
        ctx.stroke();
      }
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'asuraMissile': {
      const dir = p.vx >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.fillStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-18, 0, 10 + Math.sin(t * 0.9) * 3, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillRect(-10, -5, 20, 10);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(10, -5);
      ctx.lineTo(20, 0);
      ctx.lineTo(10, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    case 'pretaBarrier': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 38 + Math.sin(t * 0.3) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e9d5ff';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 38 + Math.sin(t * 0.3) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'humanSoulRip': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(192, 132, 252, 0.65)';
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.quadraticCurveTo(0, -28 + Math.sin(t * 0.4) * 8, 22, 0);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'chibakuTensei': {
      const prog = Math.min(1, 1 - p.life / Math.max(1, p.maxLife));
      const rad = 18 + prog * 48;
      ctx.save();
      ctx.translate(rx, ry);
      // Black gravity core + orbiting shattered boulders
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = t * 0.16 + (i * Math.PI) / 4;
        ctx.fillStyle = i % 2 === 0 ? '#64748b' : '#475569';
        ctx.fillRect(Math.cos(a) * rad - 8, Math.sin(a) * rad - 8, 16, 16);
      }
      ctx.restore();
      return true;
    }

    case 'kingOfHellRevival': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.fillStyle = 'rgba(22, 163, 74, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();
      // Towering demonic King of Hell mask
      ctx.fillStyle = '#3b0764';
      ctx.beginPath();
      ctx.roundRect(-30, -42, 60, 66, 14);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-20, -24, 12, 8);
      ctx.fillRect(8, -24, 12, 8);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(-14, 0, 28, 14);
      ctx.restore();
      return true;
    }

    case 'asuraLaserCannon': {
      const dir = p.vx >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(dir, 1);
      ctx.globalCompositeOperation = 'lighter';
      const hw = p.w * 0.5;
      ctx.fillStyle = 'rgba(147, 51, 234, 0.72)';
      ctx.fillRect(-hw, -p.h * 0.5, p.w, p.h);
      ctx.fillStyle = '#f3e8ff';
      ctx.fillRect(-hw, -p.h * 0.26, p.w, p.h * 0.52);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-hw, -p.h * 0.1, p.w, p.h * 0.2);
      ctx.restore();
      return true;
    }

    case 'sixPathsCataclysm': {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = -2; i <= 2; i++) {
        const ox = i * 44;
        const oy = Math.sin(t * 0.4 + i) * 14;
        ctx.fillStyle = 'rgba(168, 85, 247, 0.52)';
        ctx.fillRect(ox - 12, oy - 38, 24, 72);
        ctx.fillStyle = '#e9d5ff';
        ctx.beginPath();
        ctx.arc(ox, oy - 44, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return true;
    }

    default:
      return false;
  }
}
