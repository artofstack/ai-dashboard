// 수동으로 선택하는 계정 라벨. 기준일과 Anthropic 출처는 README의 '구독 플랜'에 기록한다.
import { t } from './i18n.js';
export const QUOTA_PLAN_GROUPS = [
  { label: '개인', options: [
    { id: 'free', label: 'Free' },
    { id: 'pro', label: 'Pro' },
    { id: 'max', label: 'Max' },
    { id: 'ultra', label: 'Ultra' },
  ] },
  { label: '조직', options: [
    { id: 'team-standard', label: '팀 (스탠다드)' },
    { id: 'team-premium', label: '팀 (프리미엄)' },
    { id: 'enterprise', label: 'Enterprise' },
    { id: 'education', label: 'Education' },
  ] },
  { label: '그 외', options: [{ id: 'other', label: '기타' }] },
];

const labels = new Map(QUOTA_PLAN_GROUPS.flatMap(group => group.options.map(({ id, label }) => [id, label])));

export function isQuotaPlan(id) {
  return id === '' || labels.has(id);
}

export function quotaPlanLabel(id) {
  return t(labels.get(id) ?? '');
}

// 5시간 한도 없이 주간 한도만 적용되는 플랜.
const WEEKLY_ONLY = new Set(['ultra']);

export function quotaPlanHasPeriod(id, period) {
  return period !== 'five' || !WEEKLY_ONLY.has(id);
}
