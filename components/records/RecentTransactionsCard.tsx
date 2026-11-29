'use client'

import { useState } from 'react'
import { Link } from '@/i18n/routing'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Eye,
  Receipt,
  Sprout,
  X
} from 'lucide-react'
import { TransactionItem } from '@/app/actions/records'

interface RecentTransactionsCardProps {
  transactions: TransactionItem[]
}

export default function RecentTransactionsCard({ transactions }: RecentTransactionsCardProps) {
  const [selectedReceipt, setSelectedReceipt] = useState<string | null>(null)
  const [imageLoadError, setImageLoadError] = useState(false)

  return (
    <>
      <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 overflow-hidden">
        <div className="border-b p-4 bg-emerald-50/50 flex justify-between items-center">
          <h3 className="font-bold text-emerald-950 text-sm">Recent Transactions</h3>
          <Link
            href="/records/transactions"
            className="text-xs text-emerald-700 hover:underline flex items-center gap-0.5 font-semibold"
          >
            All <ChevronRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="p-4">
          {transactions.length === 0 ? (
            <div className="text-center py-6 space-y-2">
              <p className="text-gray-400 text-xs">No transactions recorded yet.</p>
              <Link
                href="/records/transaction"
                className="inline-block text-xs font-bold text-emerald-700 hover:underline"
              >
                + Record Transaction
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-start justify-between p-2.5 rounded-xl border border-gray-100 hover:bg-emerald-50/30 transition gap-2"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${
                        tx.direction === 'IN'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {tx.direction === 'IN' ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-bold text-gray-900 text-xs truncate">{tx.category}</p>
                        {tx.source === 'ocr' && (
                          <span className="bg-orange-100 text-orange-800 text-[9px] font-bold px-1.5 py-0.5 rounded-full border border-orange-200">
                            OCR
                          </span>
                        )}
                      </div>
                      {tx.description && (
                        <p className="text-[11px] text-gray-600 truncate mt-0.5">{tx.description}</p>
                      )}
                      <div className="flex items-center gap-2 text-[10px] text-gray-400 mt-0.5 flex-wrap">
                        <span>{tx.transaction_date}</span>
                        {tx.related_crop_name && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
                            <Sprout className="w-2.5 h-2.5" />
                            {tx.related_crop_name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end flex-shrink-0">
                    <span
                      className={`font-extrabold text-xs whitespace-nowrap ${
                        tx.direction === 'IN' ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {tx.direction === 'IN' ? '+' : '-'} ₹{Number(tx.amount).toLocaleString('en-IN')}
                    </span>

                    {tx.receipt_image_url && (
                      <button
                        type="button"
                        onClick={() => {
                          setImageLoadError(false)
                          setSelectedReceipt(tx.receipt_image_url || null)
                        }}
                        className="text-[11px] text-orange-700 hover:text-orange-900 font-semibold flex items-center gap-1 mt-1 underline cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Receipt
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Receipt Image Modal */}
      {selectedReceipt && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setSelectedReceipt(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b flex justify-between items-center bg-gray-50">
              <h4 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-600" />
                Saved Receipt Attachment
              </h4>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="p-1 hover:bg-gray-200 rounded-lg text-gray-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 max-h-[75vh] overflow-auto flex items-center justify-center bg-gray-900/5">
              {imageLoadError ? (
                <p className="text-sm text-gray-500 py-8 text-center">
                  Unable to load receipt image preview.
                </p>
              ) : (
                <img
                  src={selectedReceipt}
                  alt="Saved receipt"
                  onError={() => setImageLoadError(true)}
                  className="max-w-full rounded-xl object-contain shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
