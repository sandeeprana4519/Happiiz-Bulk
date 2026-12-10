import type { DietaryType } from '../types/models';

interface DietaryBadgeProps {
  type?: DietaryType;
  showLabel?: boolean;
  size?: 'sm' | 'md';
}

export function DietaryBadge({
  type = 'VEG',
  showLabel = false,
  size = 'sm',
}: DietaryBadgeProps) {
  const isNonVeg = type === 'NON_VEG';
  const boxSize = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const dotSize = size === 'md' ? 'w-2 h-2' : 'w-1.5 h-1.5';

  return (
    <span
      className="inline-flex items-center gap-1.5 shrink-0"
      title={isNonVeg ? 'Non-Vegetarian' : 'Vegetarian'}
      aria-label={isNonVeg ? 'Non-Vegetarian' : 'Vegetarian'}
    >
      <span
        className={`${boxSize} rounded-[3px] border-[1.5px] flex items-center justify-center bg-white shrink-0 ${
          isNonVeg ? 'border-red-700' : 'border-emerald-700'
        }`}
      >
        <span
          className={`${dotSize} rounded-full ${
            isNonVeg ? 'bg-red-700' : 'bg-emerald-700'
          }`}
        />
      </span>
      {showLabel && (
        <span
          className={`text-[11px] font-semibold whitespace-nowrap ${
            isNonVeg ? 'text-red-800' : 'text-emerald-800'
          }`}
        >
          {isNonVeg ? 'Non-Veg' : 'Veg'}
        </span>
      )}
    </span>
  );
}
