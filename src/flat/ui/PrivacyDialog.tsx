import { PRIVACY_POLICY } from "@/telemetry/policy"

import { FlatDialog } from "./FlatDialog"

export function PrivacyDialog({ onClose }: { onClose: () => void }) {
  return (
    <FlatDialog title={PRIVACY_POLICY.title} onClose={onClose} className="fl-dialog--frost">
      <div className="fl-policy">
        {PRIVACY_POLICY.body.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </FlatDialog>
  )
}
