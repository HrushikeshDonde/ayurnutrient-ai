import { jsPDF } from 'jspdf';
import type { DietDay, DietPlan, PatientProfile } from '../types';

function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function pdfSafe(text: string): string {
  return String(text ?? '')
    .replace(/•/g, '|')
    .replace(/→/g, '->')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF–—‘’“”]/g, '');
}

function drawDayToCanvas(
  day: DietDay,
  headerLabel?: string,
  subLabel?: string
): { dataUrl: string; aspect: number } {
  const width = 1120;
  const headerOffset = headerLabel ? 92 : 0;
  const rowHeight = 68;
  const height = headerOffset + 56 + day.meals.length * rowHeight + 16;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  let y = 0;
  if (headerLabel) {
    ctx.fillStyle = '#1B4332';
    ctx.fillRect(0, 0, width, 10);
    ctx.fillStyle = '#92400E';
    ctx.font = 'bold 16px "DM Sans", "Noto Sans Devanagari", Arial, sans-serif';
    ctx.fillText('AI WELLNESS DRAFT — PENDING DIETITIAN APPROVAL', 20, 38);
    ctx.fillStyle = '#1B4332';
    ctx.font = 'bold 26px "Plus Jakarta Sans", "Noto Sans Devanagari", Arial, sans-serif';
    ctx.fillText(headerLabel, 20, 68);
    if (subLabel) {
      ctx.fillStyle = '#4B6358';
      ctx.font = '15px "DM Sans", "Noto Sans Devanagari", Arial, sans-serif';
      ctx.fillText(subLabel, 20, 88);
    }
    y = headerOffset;
  }

  // Day banner
  ctx.fillStyle = '#EAF3EE';
  ctx.fillRect(16, y + 8, width - 32, 42);
  ctx.strokeStyle = '#C9DDD2';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(16, y + 8, width - 32, 42);
  ctx.fillStyle = '#1B4332';
  ctx.font = 'bold 20px "Plus Jakarta Sans", "Noto Sans Devanagari", Arial, sans-serif';
  ctx.fillText(day.label || `Day ${day.day}`, 30, y + 36);

  y += 50;
  day.meals.forEach((meal, idx) => {
    const ry = y + idx * rowHeight;
    ctx.fillStyle = idx % 2 === 1 ? '#F8FCFA' : '#FFFFFF';
    ctx.fillRect(16, ry, width - 32, rowHeight);
    ctx.strokeStyle = '#E2ECE7';
    ctx.lineWidth = 1;
    ctx.strokeRect(16, ry, width - 32, rowHeight);

    ctx.fillStyle = '#2D6A4F';
    ctx.font = 'bold 15px "DM Sans", "Noto Sans Devanagari", Arial, sans-serif';
    ctx.fillText(meal.slot, 30, ry + 32);

    ctx.fillStyle = '#172A22';
    ctx.font = 'bold 19px "DM Sans", "Noto Sans Devanagari", Arial, sans-serif';
    ctx.fillText(meal.dish_name, 180, ry + 28);

    ctx.fillStyle = '#4B6358';
    ctx.font = '15px "DM Sans", "Noto Sans Devanagari", Arial, sans-serif';
    ctx.fillText(meal.prep_tip, 180, ry + 53);

    ctx.fillStyle = '#2D6A4F';
    ctx.font = 'bold 14px "DM Sans", "Noto Sans Devanagari", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(meal.tag, width - 30, ry + 32);
    ctx.textAlign = 'left';
  });

  return { dataUrl: canvas.toDataURL('image/png'), aspect: height / width };
}

export function exportDietPlanPdf(
  plan: DietPlan,
  profile: PatientProfile
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 14;

  const isDevanagari =
    plan.language !== 'English' ||
    hasDevanagari(plan.plan_summary) ||
    plan.days.some((d) =>
      d.meals.some((m) => hasDevanagari(m.dish_name) || hasDevanagari(m.prep_tip))
    );

  if (isDevanagari) {
    let y = 10;
    const doshaText = profile.dosha !== 'None' ? ` · ${profile.dosha} Dosha` : '';
    plan.days.forEach((day, idx) => {
      const rendered = drawDayToCanvas(
        day,
        idx === 0 ? 'AyurNutrient AI — 7-Day Adaptive Indian Diet Plan' : undefined,
        idx === 0
          ? `${profile.dietaryPreference} · ${profile.nutritionGoal}${doshaText} · ${plan.language}`
          : undefined
      );
      const drawHeight = contentWidth * rendered.aspect;
      if (y + drawHeight > bottomLimit) {
        doc.addPage();
        y = 12;
      }
      doc.addImage(rendered.dataUrl, 'PNG', margin, y, contentWidth, drawHeight);
      y += drawHeight + 4;
    });

    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(89, 113, 102);
      doc.text(
        'AI Wellness Draft — Pending Dietitian Approval. Educational & nutrition support only.',
        margin,
        pageHeight - 6.5
      );
      doc.text(`Page ${p} of ${pages}`, pageWidth - margin, pageHeight - 6.5, {
        align: 'right',
      });
    }
    doc.save('AyurNutrient_7Day_Diet_Plan.pdf');
    return;
  }

  // Crisp vector A4 PDF for English plans
  let y = 0;
  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 15;
    }
  };

  doc.setFillColor(27, 67, 50);
  doc.rect(0, 0, pageWidth, 8, 'F');
  y = 16.5;

  // Safety badge box
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(217, 119, 6);
  doc.roundedRect(margin, y, contentWidth, 7.5, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(146, 64, 14);
  doc.text(
    'AI WELLNESS DRAFT — PENDING DIETITIAN APPROVAL',
    pageWidth / 2,
    y + 5,
    { align: 'center' }
  );
  y += 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(27, 67, 50);
  doc.text('AyurNutrient AI — 7-Day Adaptive Indian Diet Plan', margin, y);
  y += 5.2;

  const generatedDate = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const doshaPart = profile.dosha !== 'None' ? ` | Dosha: ${profile.dosha}` : '';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(75, 99, 88);
  doc.text(
    pdfSafe(
      `Generated: ${generatedDate} | Diet: ${profile.dietaryPreference} | Goal: ${profile.nutritionGoal}${doshaPart}`
    ),
    margin,
    y
  );
  y += 4.5;

  if (plan.plan_summary) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(23, 42, 34);
    const sumLines = doc.splitTextToSize(pdfSafe(plan.plan_summary), contentWidth);
    doc.text(sumLines, margin, y);
    y += sumLines.length * 4 + 3;
  }

  plan.days.forEach((day) => {
    const estimatedDayHeight = 9 + day.meals.length * 14.5;
    ensureSpace(estimatedDayHeight);

    // Day Header
    doc.setFillColor(234, 243, 238);
    doc.setDrawColor(191, 213, 201);
    doc.rect(margin, y, contentWidth, 6.8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(27, 67, 50);
    doc.text(pdfSafe(day.label || `Day ${day.day}`), margin + 3, y + 4.7);
    y += 6.8;

    day.meals.forEach((meal, idx) => {
      const dishLines = doc.splitTextToSize(pdfSafe(meal.dish_name), 96);
      const tipLines = doc.splitTextToSize(pdfSafe(meal.prep_tip), 96);
      const tagLines = doc.splitTextToSize(pdfSafe(meal.tag), 56);
      const bodyLines = Math.max(dishLines.length + tipLines.length, tagLines.length, 2);
      const rowH = Math.max(12, bodyLines * 3.8 + 4);
      ensureSpace(rowH + 1);

      if (idx % 2 === 1) {
        doc.setFillColor(248, 252, 250);
        doc.rect(margin, y, contentWidth, rowH, 'F');
      }
      doc.setDrawColor(226, 236, 231);
      doc.rect(margin, y, contentWidth, rowH, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(45, 106, 79);
      doc.text(pdfSafe(meal.slot), margin + 2.5, y + 5.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(23, 42, 34);
      doc.text(dishLines, margin + 29, y + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(75, 99, 88);
      doc.text(tipLines, margin + 29, y + 4.8 + dishLines.length * 3.9 + 0.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.3);
      doc.setTextColor(45, 106, 79);
      doc.text(tagLines, pageWidth - margin - 2.5, y + 5, { align: 'right' });

      y += rowH;
    });

    y += 4.5;
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(213, 228, 220);
    doc.line(margin, pageHeight - 10.5, pageWidth - margin, pageHeight - 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(89, 113, 102);
    doc.text(
      'AI Wellness Draft — Pending Dietitian Approval. Educational & nutrition support only — not medical advice.',
      margin,
      pageHeight - 6.5
    );
    doc.text(`Page ${p} of ${pages}`, pageWidth - margin, pageHeight - 6.5, {
      align: 'right',
    });
  }

  doc.save('AyurNutrient_7Day_Diet_Plan.pdf');
}
