import type { FieldType, FormFieldDef } from './types';

export interface ParsedFormDraft {
  label?: string;
  steps: string[];
  fields: FormFieldDef[];
  warnings: string[];
}

function toFieldKey(label: string, usedKeys: Set<string>, fallbackIndex: number): string {
  const cleaned = label
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  let base = cleaned
    .map((word, idx) =>
      idx === 0
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    )
    .join('');

  if (!base || !/^[a-zA-Z]/.test(base)) {
    base = `field_${fallbackIndex + 1}`;
  }
  base = base.slice(0, 56);

  let candidate = base;
  let suffix = 2;
  while (usedKeys.has(candidate)) {
    candidate = `${base}_${suffix}`;
    suffix += 1;
  }
  usedKeys.add(candidate);
  return candidate;
}

function inferSummaryRole(label: string, key: string): FormFieldDef['summaryRole'] {
  const lower = `${label} ${key}`.toLowerCase();
  if (lower.includes('visa category') || lower.includes('visa type')) return 'visaCategory';
  if (lower.includes('application type') || lower.includes('entry scope') || lower.includes('entry type')) {
    return 'applicationType';
  }
  if (lower.includes('office update') || lower.includes('update note')) return 'officeUpdateNote';
  return 'none';
}

export function parseRedactedFieldList(rawText: string): {
  ok: boolean;
  error?: string;
  draft?: ParsedFormDraft;
} {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste a redacted field list or JSON schema first.' };
  }

  // 1. Try JSON format first if it starts with { or [
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as
        | { label?: string; steps?: unknown[]; fields?: unknown[] }
        | unknown[];
      const rawFields = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.fields)
          ? parsed.fields
          : [];
      if (rawFields.length === 0) {
        return { ok: false, error: 'JSON input did not contain any fields.' };
      }

      const rawSteps =
        !Array.isArray(parsed) && Array.isArray(parsed.steps)
          ? parsed.steps.map((s) => String(s || '').trim()).filter(Boolean)
          : ['Step 1: Case Details'];

      const usedKeys = new Set<string>();
      const fields: FormFieldDef[] = rawFields.map((item, idx) => {
        const obj = (item || {}) as Record<string, unknown>;
        const label = String(obj.label || `Field ${idx + 1}`).trim();
        const rawKey = String(obj.key || '').trim();
        const key =
          rawKey && /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(rawKey) && !usedKeys.has(rawKey)
            ? (usedKeys.add(rawKey), rawKey)
            : toFieldKey(label, usedKeys, idx);
        const typeCandidate = String(obj.type || 'text').toLowerCase() as FieldType;
        const type: FieldType = ['text', 'textarea', 'select', 'date', 'checkbox', 'checklist'].includes(
          typeCandidate
        )
          ? typeCandidate
          : 'text';
        const stepIndex =
          typeof obj.stepIndex === 'number' && obj.stepIndex >= 0 && obj.stepIndex < rawSteps.length
            ? obj.stepIndex
            : 0;

        const options = Array.isArray(obj.options)
          ? obj.options.map((o) => String(o || '').trim()).filter(Boolean)
          : type === 'select'
            ? ['Option A', 'Option B']
            : undefined;
        const defaultChecklistItems = Array.isArray(obj.defaultChecklistItems)
          ? obj.defaultChecklistItems.map((c) => String(c || '').trim()).filter(Boolean)
          : type === 'checklist'
            ? ['Intake reviewed']
            : undefined;

        const condObj =
          obj.conditionalOn && typeof obj.conditionalOn === 'object'
            ? (obj.conditionalOn as { fieldKey?: unknown; equals?: unknown })
            : null;

        return {
          key,
          label,
          type,
          required: Boolean(obj.required),
          stepIndex,
          order: idx,
          placeholder: obj.placeholder ? String(obj.placeholder).trim() : undefined,
          helpText: obj.helpText ? String(obj.helpText).trim() : undefined,
          options,
          defaultChecklistItems,
          conditionalOn: condObj?.fieldKey
            ? {
                fieldKey: String(condObj.fieldKey).trim(),
                equals: Array.isArray(condObj.equals)
                  ? condObj.equals.map((v) => String(v))
                  : String(condObj.equals ?? ''),
              }
            : undefined,
          summaryRole:
            (obj.summaryRole as FormFieldDef['summaryRole']) || inferSummaryRole(label, key),
        };
      });

      return {
        ok: true,
        draft: {
          label: !Array.isArray(parsed) && parsed.label ? String(parsed.label).trim() : undefined,
          steps: rawSteps.length > 0 ? rawSteps : ['Step 1: Case Details'],
          fields,
          warnings: [],
        },
      };
    } catch {
      return { ok: false, error: 'Invalid JSON syntax in field list.' };
    }
  }

  // 2. Parse structured text / redacted field list lines
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const steps: string[] = [];
  const rawParsed: Array<{
    label: string;
    type: FieldType;
    required: boolean;
    stepIndex: number;
    options?: string[];
    defaultChecklistItems?: string[];
    rawCondition?: { targetRef: string; equalsRaw: string };
  }> = [];
  const warnings: string[] = [];

  for (const rawLine of lines) {
    // Check if step/section heading
    const headingMatch =
      rawLine.match(/^#{1,4}\s*(?:Step\s*\d+\s*[:.-]\s*)?(.+)$/i) ||
      rawLine.match(/^Step\s+\d+\s*[:.-]\s*(.+)$/i) ||
      rawLine.match(/^\[(?:Step|Section)\s*[:.-]\s*([^\]]+)\]$/i);

    if (headingMatch) {
      const stepTitle = headingMatch[1].trim();
      if (stepTitle) {
        steps.push(stepTitle);
      }
      continue;
    }

    // Strip leading bullets or numbering
    let line = rawLine.replace(/^(?:[-*•]+|\d+[.)])\s*/, '').trim();
    if (!line) continue;

    // Extract conditional expression e.g. [if Visa Type = Study Permit, Work Permit] or (when ...)
    let rawCondition: { targetRef: string; equalsRaw: string } | undefined;
    const condMatch =
      line.match(/\[(?:if|when|conditional(?:\s+on)?)\s*[:\s]\s*([^=[\]]+?)\s*=\s*([^\]]+)\]/i) ||
      line.match(/\((?:if|when)\s+([^=)]+?)\s*=\s*([^)]+)\)/i);
    if (condMatch) {
      rawCondition = {
        targetRef: condMatch[1].trim(),
        equalsRaw: condMatch[2].trim(),
      };
      line = line.replace(condMatch[0], '').trim();
    }

    // Detect required/optional markers
    let required = false;
    if (/\*/.test(line) || /\(\s*required\s*\)/i.test(line) || /\[\s*required\s*\]/i.test(line)) {
      required = true;
    }
    if (/\(\s*optional\s*\)/i.test(line) || /\[\s*optional\s*\]/i.test(line)) {
      required = false;
    }
    line = line
      .replace(/\(\s*(?:required|optional)\s*\)/gi, '')
      .replace(/\[\s*(?:required|optional)\s*\]/gi, '')
      .replace(/\*/g, '')
      .trim();

    // Detect type + options inside (...) or [...]
    let type: FieldType = 'text';
    let options: string[] | undefined;
    let defaultChecklistItems: string[] | undefined;

    const typeSpecMatch =
      line.match(/\((select|dropdown|date|textarea|multi-?line|notes|checkbox|checklist|text)(?:\s*[:|]\s*([^)]+))?\)\s*$/i) ||
      line.match(/\[(select|dropdown|date|textarea|multi-?line|notes|checkbox|checklist|text)(?:\s*[:|]\s*([^\]]+))?\]\s*$/i);

    if (typeSpecMatch) {
      const token = typeSpecMatch[1].toLowerCase();
      const payload = typeSpecMatch[2]?.trim();
      line = line.slice(0, typeSpecMatch.index).trim();

      if (token === 'select' || token === 'dropdown') {
        type = 'select';
        options = payload
          ? payload
              .split(/[,|;]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : ['Option A', 'Option B'];
      } else if (token === 'checklist') {
        type = 'checklist';
        defaultChecklistItems = payload
          ? payload
              .split(/[,|;]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : ['Checklist item 1'];
      } else if (token === 'date') {
        type = 'date';
      } else if (token === 'textarea' || token === 'multiline' || token === 'multi-line' || token === 'notes') {
        type = 'textarea';
      } else if (token === 'checkbox') {
        type = 'checkbox';
      } else {
        type = 'text';
      }
    } else if (/:\s*[^:]+[,|][^:]+$/.test(line)) {
      // Support "Visa Type: Visitor, Study, Work" shorthand
      const colonIdx = line.indexOf(':');
      const maybeLabel = line.slice(0, colonIdx).trim();
      const maybeOpts = line
        .slice(colonIdx + 1)
        .split(/[,|;]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (maybeLabel && maybeOpts.length >= 2) {
        line = maybeLabel;
        type = 'select';
        options = maybeOpts;
      }
    } else if (/\bdate\b/i.test(line) && !/\bupdate\b/i.test(line)) {
      type = 'date';
    } else if (/\bchecklist\b/i.test(line)) {
      type = 'checklist';
      defaultChecklistItems = ['Checklist item 1'];
    } else if (/\bnotes?\b|\bcomments?\b|\bremarks?\b/i.test(line)) {
      type = 'textarea';
    }

    const cleanLabel = line.replace(/[:\-–]+$/, '').trim();
    if (!cleanLabel) continue;

    if (steps.length === 0) {
      steps.push('Case Details');
    }

    rawParsed.push({
      label: cleanLabel,
      type,
      required,
      stepIndex: steps.length - 1,
      options,
      defaultChecklistItems,
      rawCondition,
    });
  }

  if (rawParsed.length === 0) {
    return {
      ok: false,
      error:
        'Could not detect any fields. Enter one field per line (e.g. "Application Type* (select: Initial, Extension)").',
    };
  }

  const usedKeys = new Set<string>();
  const fields: FormFieldDef[] = rawParsed.map((item, idx) => {
    const key = toFieldKey(item.label, usedKeys, idx);
    return {
      key,
      label: item.label,
      type: item.type,
      required: item.required,
      stepIndex: item.stepIndex,
      order: idx,
      options: item.options,
      defaultChecklistItems: item.defaultChecklistItems,
      summaryRole: inferSummaryRole(item.label, key),
    };
  });

  // Resolve conditional references after all keys are generated
  for (let i = 0; i < rawParsed.length; i++) {
    const cond = rawParsed[i].rawCondition;
    if (!cond) continue;
    const refLower = cond.targetRef.toLowerCase();
    const targetField = fields.find(
      (f, fIdx) =>
        fIdx !== i &&
        (f.key.toLowerCase() === refLower ||
          f.label.toLowerCase() === refLower ||
          f.label.toLowerCase().includes(refLower))
    );
    if (!targetField) {
      warnings.push(
        `Could not match conditional target "${cond.targetRef}" on "${fields[i].label}".`
      );
      continue;
    }
    const vals = cond.equalsRaw
      .split(/[,|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    fields[i].conditionalOn = {
      fieldKey: targetField.key,
      equals: vals.length > 1 ? vals : vals[0] || '',
    };
  }

  return {
    ok: true,
    draft: {
      steps: steps.length > 0 ? steps : ['Case Details'],
      fields,
      warnings,
    },
  };
}
