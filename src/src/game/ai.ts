import { AIDifficulty, createEmptyInput, FighterRuntime, InputState, Projectile } from './types';

export class FighterAI {
  private decisionTimer = 0;
  private blockHoldFrames = 0;
  private blockCooldownFrames = 0;
  private currentAction: 'approach' | 'retreat' | 'idle' | 'jump_in' = 'approach';
  private difficulty: AIDifficulty;

  constructor(difficulty: AIDifficulty) {
    this.difficulty = difficulty;
  }

  public setDifficulty(difficulty: AIDifficulty) {
    this.difficulty = difficulty;
  }

  public getDifficulty(): AIDifficulty {
    return this.difficulty;
  }

  public update(self: FighterRuntime, opp: FighterRuntime, projectiles: Projectile[]): InputState {
    const input = createEmptyInput();

    // Trapped in Unlimited Void / Tsukuyomi stun!
    if (self.domainStunnedFrames > 0) {
      this.blockHoldFrames = 0;
      return input;
    }

    if (this.blockCooldownFrames > 0) this.blockCooldownFrames--;

    const dist = Math.abs(opp.x - self.x);
    const dirToOpp: 1 | -1 = opp.x >= self.x ? 1 : -1;

    const tuning =
      this.difficulty === 'easy'
        ? { attackChance: 0.036, blockChance: 0.16, skillChance: 0.018, jumpChance: 0.01 }
        : this.difficulty === 'normal'
          ? { attackChance: 0.068, blockChance: 0.34, skillChance: 0.028, jumpChance: 0.016 }
          : { attackChance: 0.105, blockChance: 0.54, skillChance: 0.042, jumpChance: 0.022 };

    this.decisionTimer--;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = Math.floor(8 + Math.random() * (this.difficulty === 'easy' ? 18 : 12));
      const r = Math.random();
      if (dist > 140) this.currentAction = r < 0.76 ? 'approach' : r < 0.9 ? 'jump_in' : 'idle';
      else if (dist > 70) this.currentAction = r < 0.62 ? 'approach' : r < 0.8 ? 'retreat' : 'jump_in';
      else this.currentAction = r < 0.35 ? 'retreat' : r < 0.68 ? 'idle' : 'approach';
    }

    // Transform smoothly when ready (without looping Megumi <-> Mahoraga swap!)
    const nextFormCost = self.formLevel === 0 ? 50 : self.formLevel === 1 ? 100 : 999;
    if (
      !self.mahoragaUnlocked &&
      self.awaken >= nextFormCost &&
      Math.random() < 0.08 &&
      (self.state === 'idle' || self.state === 'walk')
    ) {
      input.transform = true;
      return input;
    }

    // Realistic Energy Barrier Block (rolls once per threat instead of every frame!)
    if (this.blockHoldFrames > 0) {
      this.blockHoldFrames--;
      input.block = true;
      return input;
    }

    const incomingProj = projectiles.find((p) => {
      if (p.owner === self.slot) return false;
      const dx = p.x - self.x;
      return Math.abs(dx) < 115 && (p.vx === 0 || Math.sign(p.vx) !== Math.sign(dx));
    });
    const oppSwinging =
      opp.state === 'm1_1' ||
      opp.state === 'm1_2' ||
      opp.state === 'm1_3' ||
      opp.state === 'm1_4' ||
      opp.state === 'heavy' ||
      opp.state === 'skill1' ||
      opp.state === 'skill2';

    if (this.blockCooldownFrames <= 0 && (incomingProj || (oppSwinging && dist < 84))) {
      if (Math.random() < tuning.blockChance) {
        this.blockHoldFrames = Math.floor(14 + Math.random() * 14);
        this.blockCooldownFrames = this.blockHoldFrames + (this.difficulty === 'easy' ? 48 : this.difficulty === 'normal' ? 32 : 20);
        input.block = true;
        return input;
      }
      this.blockCooldownFrames = 18;
    }

    // Fluid 4-hit M1 auto-chaining
    if (self.state === 'm1_1' && self.attackHasHit) {
      input.light = true;
      return input;
    }
    if (self.state === 'm1_2' && self.attackHasHit && Math.random() < 0.85) {
      input.light = true;
      return input;
    }
    if (self.state === 'm1_3' && self.attackHasHit && Math.random() < 0.8) {
      if (Math.random() < 0.65) input.light = true;
      else input.heavy = true;
      return input;
    }

    // Use Summon / Avatar / Special Technique (slot 3)
    if (self.cdSummon <= 0 && Math.random() < tuning.skillChance * (self.config.summon.behavior === 'technique' ? 0.68 : 0.5)) {
      input.summon = true;
      return input;
    }

    // Cast Domain Expansion / Ultimate / Genjutsu (slot 4)
    if (self.cdDomain <= 0 && self.awaken >= 20 && Math.random() < tuning.skillChance * 0.34) {
      input.domain = true;
      return input;
    }

    // Movement & Flash Step
    if (this.currentAction === 'approach') {
      if (dirToOpp === 1) input.right = true;
      else input.left = true;
      if (dist > 135 && self.dashCooldown <= 0 && Math.random() < 0.05) input.dash = true;
    } else if (this.currentAction === 'retreat') {
      if (dirToOpp === 1) input.left = true;
      else input.right = true;
    } else if (this.currentAction === 'jump_in') {
      if (dirToOpp === 1) input.right = true;
      else input.left = true;
      if (self.y >= 241) input.up = true;
    }

    // Attacks by range
    if (dist < (self.config.id === 'mahoraga' ? 84 : 66) && Math.random() < tuning.attackChance) {
      if (Math.random() < 0.72) input.light = true;
      else input.heavy = true;
      return input;
    }

    if (dist >= 58 && dist < 290 && Math.random() < tuning.skillChance) {
      if (self.cdSkill1 <= 0 && (self.cdSkill2 > 0 || Math.random() < 0.58)) {
        input.skill1 = true;
        return input;
      } else if (self.cdSkill2 <= 0) {
        input.skill2 = true;
        return input;
      }
    }

    if (dist < 110 && Math.random() < tuning.jumpChance && self.y >= 241) {
      input.up = true;
      if (dirToOpp === 1) input.right = true;
      else input.left = true;
    }

    return input;
  }
}
