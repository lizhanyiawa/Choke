import { PRIVACY_POLICY } from "@/flat/login/legalDocs"

import { FlatDialog } from "./FlatDialog"

export function PrivacyDialog({ onClose }: { onClose: () => void }) {
  return (
    <FlatDialog title={PRIVACY_POLICY.title} onClose={onClose} className="fl-dialog--frost">
      <div className="fl-policy">
        <p>{PRIVACY_POLICY.summary}</p>
        {PRIVACY_POLICY.sections.map((section) => (
          <section key={section.heading}>
            <h3>{section.heading}</h3>
            {section.body.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </section>
        ))}
      </div>
    </FlatDialog>
  )
}
