import { jsPDF } from 'jspdf';
import type {
  ClinicalBrief,
  PatientProfile,
  SafetyTriageResult,
} from '../types';

function pdfSafe(text: string): string {
  return String(text ?? '')
    .replace(/→/g, '->')
    .replace(/▲/g, '[HIGH] ')
    .replace(/▼/g, '[LOW] ')
    .replace(/•/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF–—‘’“”]/g, '');
}

export function exportClinicalBriefPdf(
  brief: ClinicalBrief,
  triage: SafetyTriageResult | null,
  profile: PatientProfile,
  dietitianNotes: string
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 16;

  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 16;
    }
  };

  // Top forest-green accent strip
  doc.setFillColor(27, 67, 50); // #1B4332
  doc.rect(0, 0, pageWidth, 8, 'F');
  y = 18;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(146, 64, 14); // #92400E
  doc.text(
    'AI-ASSISTED DRAFT — CLINICIAN VERIFICATION REQUIRED',
    margin,
    y
  );
  y += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(27, 67, 50); // #1B4332
  doc.text(
    pdfSafe('AyurNutrient AI — 1-Minute Pre-Consult Clinical Brief'),
    margin,
    y
  );
  y += 5.5;

  const generatedDate = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const doshaPart = profile.dosha !== 'None' ? `  |  Dosha: ${profile.dosha}` : '';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(75, 99, 88); // #4B6358
  doc.text(
    pdfSafe(
      `Generated: ${generatedDate}  |  Reports: ${brief.report_window || 'Analyzed timeline'}  |  ${profile.dietaryPreference} · ${profile.nutritionGoal}${doshaPart}`
    ),
    margin,
    y
  );
  y += 4;

  // Header divider
  doc.setDrawColor(213, 228, 220); // #D5E4DC
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Decisions API Triage Priority Box
  if (triage) {
    const isPrompt =
      triage.clinicianPriority.key === 'prompt_doctor_review_recommended';
    const boxHeight = 16;
    ensureSpace(boxHeight + 4);

    if (isPrompt) {
      doc.setFillColor(255, 249, 237); // #FFF9ED
      doc.setDrawColor(230, 201, 143); // #E6C98F
    } else {
      doc.setFillColor(240, 247, 243); // #F0F7F3
      doc.setDrawColor(189, 216, 201); // #BDD8C9
    }
    doc.roundedRect(margin, y, contentWidth, boxHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(isPrompt ? 146 : 45, isPrompt ? 64 : 106, isPrompt ? 14 : 79);
    doc.text(
      pdfSafe(`DECISIONS API TRIAGE (${triage.model})`),
      margin + 4,
      y + 5.2
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(isPrompt ? 120 : 27, isPrompt ? 53 : 67, isPrompt ? 15 : 50);
    doc.text(
      pdfSafe(
        `${triage.clinicianPriority.label}  (${Math.round(
          triage.clinicianPriority.confidence * 100
        )}% confidence)`
      ),
      margin + 4,
      y + 11.2
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 75, 64);
    const reliabilityText = triage.dataReliability.manualVerificationNeeded
      ? `Manual Verification Needed (P=${Math.round(
          triage.dataReliability.verificationProbability * 100
        )}%)`
      : `Extracted Values Verified (P(verify)=${Math.round(
          triage.dataReliability.verificationProbability * 100
        )}%)`;
    doc.text(pdfSafe(reliabilityText), pageWidth - margin - 4, y + 11.2, {
      align: 'right',
    });

    y += boxHeight + 5.5;
  }

  // Headline focus
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(23, 42, 34); // #172A22
  const headlineLines = doc.splitTextToSize(pdfSafe(brief.headline), contentWidth);
  ensureSpace(headlineLines.length * 4.5 + 3);
  doc.text(headlineLines, margin, y);
  y += headlineLines.length * 4.6 + 4;

  // Section 1: Priority Biomarker Deltas Table
  ensureSpace(18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(27, 67, 50);
  doc.text('Priority Biomarker Deltas', margin, y);
  y += 3;

  const colX = {
    test: margin,
    prev: margin + 54,
    latest: margin + 88,
    delta: margin + 122,
    status: margin + 160,
  };
  const colWidths = {
    test: 52,
    prev: 32,
    latest: 32,
    delta: 36,
    status: 22,
  };

  // Table header
  doc.setFillColor(234, 243, 238); // #EAF3EE
  doc.setDrawColor(213, 228, 220);
  doc.rect(margin, y, contentWidth, 7.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(27, 67, 50);
  doc.text('Test', colX.test + 2.5, y + 4.8);
  doc.text('Previous', colX.prev + 2, y + 4.8);
  doc.text('Latest', colX.latest + 2, y + 4.8);
  doc.text('Delta', colX.delta + 2, y + 4.8);
  doc.text('Status', colX.status + 2, y + 4.8);
  y += 7.2;

  if (brief.priority_deltas.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(75, 99, 88);
    doc.text('No abnormal or significant biomarker deltas flagged.', margin + 2.5, y + 5.5);
    y += 9;
  } else {
    brief.priority_deltas.forEach((row, idx) => {
      const testLines = doc.splitTextToSize(pdfSafe(row.test), colWidths.test - 3);
      const prevLines = doc.splitTextToSize(pdfSafe(row.previous), colWidths.prev - 3);
      const latestLines = doc.splitTextToSize(pdfSafe(row.latest), colWidths.latest - 3);
      const deltaLines = doc.splitTextToSize(pdfSafe(row.delta), colWidths.delta - 3);
      const lineCount = Math.max(
        testLines.length,
        prevLines.length,
        latestLines.length,
        deltaLines.length,
        1
      );
      const rowHeight = Math.max(7.2, lineCount * 4 + 3.2);
      ensureSpace(rowHeight + 1);

      if (idx % 2 === 1) {
        doc.setFillColor(248, 252, 250);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
      }
      doc.setDrawColor(230, 239, 234);
      doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.3);
      doc.setTextColor(23, 42, 34);
      doc.text(testLines, colX.test + 2.5, y + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 75, 64);
      doc.text(prevLines, colX.prev + 2, y + 4.8);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(23, 42, 34);
      doc.text(latestLines, colX.latest + 2, y + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 75, 64);
      doc.text(deltaLines, colX.delta + 2, y + 4.8);

      doc.setFont('helvetica', 'bold');
      if (row.flag === 'High') doc.setTextColor(153, 27, 27);
      else if (row.flag === 'Low' || row.flag === 'Uncertain')
        doc.setTextColor(146, 64, 14);
      else if (row.flag === 'Normal') doc.setTextColor(45, 106, 79);
      else doc.setTextColor(51, 75, 64);
      doc.text(pdfSafe(row.flag), colX.status + 2, y + 4.8);

      y += rowHeight;
    });
  }

  y += 6;

  // Section 2: Data Gaps & Uncertain Values
  const gapLinesAll: string[] =
    brief.data_gaps.length === 0
      ? ['All extracted values were clearly legible with matching units.']
      : brief.data_gaps.map(
          (g) => `${g.item}: ${g.issue} (${g.action})`
        );

  const wrappedGapBlocks = gapLinesAll.map((txt) =>
    doc.splitTextToSize(pdfSafe(`- ${txt}`), contentWidth - 8)
  );
  const gapBodyHeight = wrappedGapBlocks.reduce(
    (sum, lines) => sum + lines.length * 4 + 1.5,
    0
  );
  const gapBoxHeight = Math.max(15, 9 + gapBodyHeight + 2);
  ensureSpace(gapBoxHeight + 3);

  doc.setFillColor(255, 253, 246); // #FFFDF6
  doc.setDrawColor(230, 213, 176); // #E6D5B0
  doc.roundedRect(margin, y, contentWidth, gapBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(120, 53, 15); // #78350F
  doc.text('Data Gaps & Uncertain Values', margin + 4, y + 5.8);

  let gy = y + 10.6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(92, 70, 42);
  wrappedGapBlocks.forEach((lines) => {
    doc.text(lines, margin + 4, gy);
    gy += lines.length * 4 + 1.5;
  });

  y += gapBoxHeight + 6;

  // Helper for bullet sections
  const renderBulletSection = (title: string, bullets: string[]) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(27, 67, 50);
    doc.text(pdfSafe(title), margin, y);
    y += 1.8;
    doc.setDrawColor(226, 236, 231);
    doc.line(margin, y, pageWidth - margin, y);
    y += 4.6;

    doc.setFontSize(8.5);
    bullets.forEach((raw) => {
      const clean = pdfSafe(raw.replace(/^[-•*]\s*/, '').trim());
      const lines = doc.splitTextToSize(`- ${clean}`, contentWidth - 2);
      ensureSpace(lines.length * 4.1 + 1.8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 75, 64);
      doc.text(lines, margin + 1.5, y);
      y += lines.length * 4.1 + 1.8;
    });
    y += 3.5;
  };

  renderBulletSection('Subjective & Context Snapshot', brief.subjective_snapshot);
  renderBulletSection(
    'Draft Nutrition Discussion Points (Non-Diagnostic)',
    brief.nutrition_discussion_points
  );
  renderBulletSection(
    'Suggested Follow-Up & Monitoring',
    brief.follow_up_monitoring
  );

  // Clinician's Dietitian Notes
  const notesText = pdfSafe(
    dietitianNotes.trim() || 'No clinician remarks recorded yet.'
  );
  const noteLines = doc.splitTextToSize(notesText, contentWidth - 8);
  const notesBoxHeight = Math.max(20, noteLines.length * 4.3 + 8);
  ensureSpace(notesBoxHeight + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(27, 67, 50);
  doc.text('Dietitian Notes', margin, y);
  y += 2.8;

  doc.setFillColor(248, 252, 250);
  doc.setDrawColor(207, 224, 215);
  doc.roundedRect(margin, y, contentWidth, notesBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', dietitianNotes.trim() ? 'normal' : 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(dietitianNotes.trim() ? 23 : 95, dietitianNotes.trim() ? 42 : 115, dietitianNotes.trim() ? 34 : 106);
  doc.text(noteLines, margin + 4, y + 6);

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(213, 228, 220);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 11.5, pageWidth - margin, pageHeight - 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(89, 113, 102);
    doc.text(
      'AI-Assisted Draft — Clinician Verification Required. Educational & nutrition support only — not for medical diagnosis or treatment.',
      margin,
      pageHeight - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7.5, {
      align: 'right',
    });
  }

  doc.save('AyurNutrient_Clinical_Brief.pdf');
}
