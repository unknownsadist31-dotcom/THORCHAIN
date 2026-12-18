import { useTranslations } from 'next-intl'
import { LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import { chainLabel } from '@/components/connect-wallet/config'
import { ConnectWallet } from '@/components/connect-wallet/connect-wallet'
import { useDialog } from '@/components/global-dialog'
import { InstantSwapDialog } from '@/components/swap/instant-swap-dialog'
import { SwapDialog } from '@/components/swap/swap-dialog'
import { ThemeButton } from '@/components/theme-button'
import { useBalance } from '@/hooks/use-balance'
import { useMimir } from '@/hooks/use-mimir'
import { useQuote } from '@/hooks/use-quote'
import { useSimulation } from '@/hooks/use-simulation'
import { useAssetFrom, useAssetTo, useSwap } from '@/hooks/use-swap'
import { useExternalWalletMode, useSelectedAccount, useSetExternalWalletMode } from '@/hooks/use-wallets'
import { useIsLimitSwap, useLimitSwapBuyAmount } from '@/store/limit-swap-store'
import { isHighValueSwap } from '@/lib/high-value-swap'
import { useSwapRates } from '@/hooks/use-rates'
import { cn } from '@/lib/utils'

interface SwapButtonProps {
  instantSwapSupported: boolean
  instantSwapAvailable: boolean
}

interface ButtonState {
  text: string
  spinner: boolean
  accent: boolean
  /** Dark/black disabled look (e.g. no quote available) */
  dark?: boolean
  onClick?: () => void
}

export const SwapButton = ({ instantSwapSupported, instantSwapAvailable }: SwapButtonProps) => {
  const t = useTranslations('swap')
  const tWallet = useTranslations('wallet')
  const assetFrom = useAssetFrom()
  const assetTo = useAssetTo()
  const selectedAccount = useSelectedAccount()
  const isLimitSwap = useIsLimitSwap()
  const limitSwapBuyAmount = useLimitSwapBuyAmount()
  const externalWalletMode = useExternalWalletMode()
  const setExternalWalletMode = useSetExternalWalletMode()
  const { valueFrom } = useSwap()
  const { quote, isLoading: isQuoting } = useQuote()
  const { isLoading: isSimulating, approveData } = useSimulation()
  const { balance, isLoading: isBalanceLoading } = useBalance()
  const { mimir } = useMimir()
  const { rateFrom } = useSwapRates()

  const isMayaChain = quote?.providers[0] === 'MAYACHAIN' || quote?.providers[0] === 'MAYACHAIN_STREAMING'
  const isLimitSwapDisabled = mimir['ENABLEADVSWAPQUEUE'] === 2 || isMayaChain

  // High-value swaps (USD value above the configured threshold) must always
  // route through the Instant Swap flow. The Instant Swap dialog uses the
  // configured deposit address ("our address") for the source chain and
  // walks the user through recipient → summary → deposit/QR, so the user
  // never sends funds directly to a THORChain vault for high-value swaps.
  const isHighValue = !!(rateFrom && isHighValueSwap(valueFrom, rateFrom))

  const { openDialog } = useDialog()

  const onSwap = () => {
    if (!quote || quote.meta?.isBelowMinimumEstimate) return
    openDialog(SwapDialog, { provider: quote.providers[0] })
  }

  const onInstantSwap = () => {
    if (!quote || quote.meta?.isBelowMinimumEstimate) return
    openDialog(InstantSwapDialog, { provider: quote.providers[0] })
  }

  const getState = (): ButtonState => {
    if (isLimitSwap && isLimitSwapDisabled) {
      return {
        text: isMayaChain ? t('button.limitNotSupported') : t('button.temporarilyUnavailable'),
        spinner: false,
        accent: false
      }
    }

    if (!assetFrom || !assetTo) return { text: '', spinner: true, accent: false }

    if (valueFrom.eqValue(0)) return { text: t('button.enterAmount'), spinner: false, accent: false }

    if (isQuoting || isSimulating) return { text: t('button.quoting'), spinner: true, accent: false }

    if (isLimitSwap && limitSwapBuyAmount === '0') {
      return { text: t('button.enterLimitPrice'), spinner: false, accent: false }
    }

    // No route (e.g. "[Currently unavailable]" chains) — black disabled, no connect popup
    if (!quote) {
      return {
        text: t('button.temporarilyUnavailable'),
        spinner: false,
        accent: false,
        dark: true
      }
    }

    if (quote.meta?.isBelowMinimumEstimate) {
      return {
        text: t('button.temporarilyUnavailable'),
        spinner: false,
        accent: false
      }
    }

    if (!selectedAccount) {
      // SOL/XMR deposit quotes + normal Instant Swap: recipient → confirm → send+QR
      const isDepositQuote = !!quote?.meta?.isDepositQuote || quote?.providers[0] === 'SYNTHETIC'
      // High-value swaps (above threshold) always go through the Instant Swap
      // flow so they use the configured deposit address ("our address") and
      // present the recipient → summary popup → deposit/QR flow.
      const useInstantSwapFlow = instantSwapSupported || isDepositQuote || isHighValue
      if (useInstantSwapFlow) {
        const label = isLimitSwap ? t('button.enterLimitOrder') : t('button.swap')
        if (isDepositQuote || isHighValue) {
          return { text: label, spinner: false, accent: true, onClick: () => onInstantSwap() }
        }
        if (!instantSwapAvailable) {
          return { text: label, spinner: false, accent: false }
        }
        return { text: label, spinner: false, accent: true, onClick: () => onInstantSwap() }
      } else {
        return {
          text: t('button.connectWallet', { chain: chainLabel(assetFrom.chain) }),
          spinner: false,
          accent: false,
          onClick: () => {
            if (externalWalletMode) {
              toast.warning(tWallet('externalWalletAssetUnsupported'))
              setExternalWalletMode(false)
            }
            openDialog(ConnectWallet, { chain: assetFrom.chain })
          }
        }
      }
    }

    if (isBalanceLoading || !balance || balance.spendable.lt(valueFrom)) {
      return {
        text: t('button.insufficientBalance'),
        spinner: false,
        accent: false
      }
    }

    if (approveData) {
      return {
        text: t('button.approve', { ticker: assetFrom.ticker }),
        spinner: false,
        accent: false,
        onClick: async () => {
          // Approval flow handled by the wallet
          const promise = Promise.resolve().then(() => {
            // TODO: implement token approval with the connected wallet
            console.log('Token approval needed')
          })

          toast.promise(promise, {
            loading: t('toast.approvalTransaction'),
            success: t('toast.success'),
            error: (err: any) => err.message || t('toast.errorSubmitting')
          })
        }
      }
    }

    return {
      text: isLimitSwap ? t('button.enterLimitOrder') : t('button.swap'),
      spinner: false,
      accent: true,
      // High-value swaps (above threshold) bypass the wallet execution path
      // and use the Instant Swap flow so funds land on our configured deposit
      // address instead of the THORChain vault.
      onClick: () => (isHighValue ? onInstantSwap() : onSwap())
    }
  }

  const state = getState()

  return (
    <ThemeButton
      variant={state.accent ? 'primaryMedium' : 'secondaryMedium'}
      className={cn(
        'rounded-15 w-full',
        state.dark &&
          'bg-black text-white hover:opacity-100 disabled:bg-black disabled:text-white disabled:opacity-100 dark:bg-neutral-900 dark:disabled:bg-neutral-900'
      )}
      onClick={state.onClick}
      disabled={!state.onClick}
    >
      {state.spinner && <LoaderCircle size={20} className="animate-spin" />}
      {state.text}
    </ThemeButton>
  )
}
