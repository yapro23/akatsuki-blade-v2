import { TitleId, TITLES, TokenId, TOKENS } from './types';

export interface CodeReward {
  coins?: number;
  titleId?: TitleId;
  tokenId?: TokenId;
  tokenQty?: number;
  description?: string;
}

/**
 * Easy-to-edit dictionary of active redeemable codes.
 * Keys must be UPPERCASE with no spaces. Player input is automatically trimmed and uppercased.
 */
export const ACTIVE_CODES: Record<string, CodeReward> = {
  AKATSUKI: {
    coins: 1000,
    titleId: 'rogue_ninja',
    description: '+1,000 Coins & "Rogue Ninja" Title',
  },
  MAHORAGA: {
    coins: 500,
    titleId: 'divine_general',
    description: '+500 Coins & "Divine General" Title',
  },
  CLASH: {
    coins: 750,
    tokenId: 'six_paths_seal',
    tokenQty: 1,
    description: '+750 Coins & 1x Six Paths Seal Token',
  },
  RELEASE: {
    coins: 2000,
    description: '+2,000 Coins',
  },
};

export function normalizeRedeemCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function formatCodeRewardMessage(reward: CodeReward): string {
  const parts: string[] = [];
  if (reward.coins && reward.coins > 0) {
    parts.push(`+${reward.coins.toLocaleString()} Coins`);
  }
  if (reward.titleId) {
    const label = TITLES[reward.titleId]?.label ?? reward.titleId;
    parts.push(`"${label}" Title Unlocked`);
  }
  if (reward.tokenId && (reward.tokenQty ?? 1) > 0) {
    const qty = reward.tokenQty ?? 1;
    const tokenName = TOKENS[reward.tokenId]?.name ?? reward.tokenId;
    parts.push(`${qty}x ${tokenName}`);
  }
  return parts.length > 0 ? `Code Redeemed! ${parts.join(' & ')}!` : 'Code Redeemed!';
}
