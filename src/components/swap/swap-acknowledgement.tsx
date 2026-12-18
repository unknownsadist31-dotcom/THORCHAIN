import { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Checkbox } from '@/components/ui/checkbox'

const externalLink = (href: string) => (chunks: ReactNode) => (
  <a className="underline" href={href} rel="noopener noreferrer" target="_blank">
    {chunks}
  </a>
)

/**
 * Risk acknowledgement / disclaimer shown in the recipient popup before the
 * user can proceed to the swap summary. Matches the new swap.thorchain.org
 * "acknowledgement part" (SwapPrivateDisclaimer): a disclaimer paragraph +
 * an "I acknowledge" checkbox that must be ticked before the Next button is
 * enabled. The user must acknowledge the risks of self-custody cross-chain
 * swaps (no reversibility, refund-only-on-failure, send-exact-amount) before
 * the swap can proceed.
 */
export const SwapAcknowledgement = ({
  checked,
  onCheckedChange
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) => {
  const t = useTranslations('swap')

  return (
    <div className="rounded-15 text-txt-label-small space-y-2 border p-5 text-sm">
      <p>{t('acknowledgement.disclaimer')}</p>
      <label className="flex cursor-pointer items-center gap-3 pt-1">
        <Checkbox
          className="size-5"
          checked={checked}
          onCheckedChange={val => onCheckedChange(val === true)}
        />
        <span className="text-txt-high-contrast">
          {t.rich('acknowledgement.acknowledge', {
            link: externalLink('https://docs.thorchain.org/')
          })}
        </span>
      </label>
    </div>
  )
}
