import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  canStaffAccessSite,
  getAuthorizedAccountFromRequest,
  getStore,
} from '@/lib/server/store';
import { parseRedactedFieldList } from '@/lib/form-parser';
import { validateFormSchemaPayload } from '@/lib/validation';
import type { FormFieldDef } from '@/lib/types';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  const account = getAuthorizedAccountFromRequest(req, 'admin');
  if (!account || account.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }
  if (account.role !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Forbidden: Only the Owner Admin can extract site form schemas.' },
      { status: 403 }
    );
  }

  const { siteId } = await context.params;
  if (!canStaffAccessSite(account, siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const store = getStore();
  const site = store.sites.find((s) => s.id === siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const mode = String(body.mode || 'text');

  if (mode === 'text') {
    const rawText = String(body.text || '');
    const parsed = parseRedactedFieldList(rawText);
    if (!parsed.ok || !parsed.draft) {
      return NextResponse.json({ error: parsed.error || 'Could not parse field list.' }, { status: 400 });
    }
    return NextResponse.json({
      draft: parsed.draft,
      source: 'redacted_field_list',
    });
  }

  if (mode === 'screenshot') {
    const mimeType = String(body.mimeType || '').toLowerCase();
    const imageBase64 = String(body.imageBase64 || '').trim();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) {
      return NextResponse.json(
        { error: 'Screenshot must be PNG, JPEG, or WebP.' },
        { status: 400 }
      );
    }
    if (!imageBase64 || imageBase64.length > 7_000_000) {
      return NextResponse.json(
        { error: 'Screenshot image is required and must be under 5 MB.' },
        { status: 400 }
      );
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          fallbackToManual: true,
          error:
            'GEMINI_API_KEY is not configured on the server. Your screenshot is displayed side-by-side so you can enter fields directly or paste a redacted field list.',
        },
        { status: 422 }
      );
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
              {
                text: `Extract ONLY the visible form steps and fields from this redacted office case form screenshot for "${site.displayName}".
Strict rules:
- Preserve the EXACT top-to-bottom field order.
- Preserve required indicators (e.g., * or "required") accurately.
- Extract visible dropdown options for select fields.
- Extract visible conditional field rules (conditionalOn: { fieldKey, equals }) if shown.
- Do NOT invent fields that are not in the screenshot (for example, do NOT add Date of Birth unless it explicitly appears in the screenshot).
- Allowed field types: "text", "textarea", "select", "date", "checkbox", "checklist".
- Return ONLY valid JSON matching:
{
  "label": "string",
  "steps": ["string"],
  "fields": [
    {
      "key": "camelCaseKey",
      "label": "Exact Visible Label",
      "type": "text|textarea|select|date|checkbox|checklist",
      "required": true|false,
      "stepIndex": 0,
      "order": 0,
      "options": ["optional array for select"],
      "defaultChecklistItems": ["optional array for checklist"],
      "conditionalOn": { "fieldKey": "parentKey", "equals": "value or array" },
      "summaryRole": "visaCategory|applicationType|officeUpdateNote|none"
    }
  ]
}`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
        },
      });

      const rawJson = (response.text || '').trim();
      const parsed = JSON.parse(rawJson) as {
        label?: string;
        steps?: string[];
        fields?: FormFieldDef[];
      };
      const check = validateFormSchemaPayload(
        parsed.label || `${site.displayName} Case Form`,
        Array.isArray(parsed.steps) && parsed.steps.length > 0 ? parsed.steps : ['Case Details'],
        Array.isArray(parsed.fields) ? parsed.fields : []
      );
      if (!check.ok || !check.sanitizedSteps || !check.sanitizedFields) {
        return NextResponse.json(
          {
            fallbackToManual: true,
            error:
              check.error ||
              'Could not validate extracted fields from screenshot. Please review or enter fields manually.',
          },
          { status: 422 }
        );
      }

      return NextResponse.json({
        draft: {
          label: parsed.label || `${site.displayName} Case Form`,
          steps: check.sanitizedSteps,
          fields: check.sanitizedFields,
          warnings: [],
        },
        source: 'screenshot_ai',
      });
    } catch {
      return NextResponse.json(
        {
          fallbackToManual: true,
          error:
            'Screenshot extraction failed. Your screenshot remains visible side-by-side so you can build fields manually or paste a redacted field list.',
        },
        { status: 422 }
      );
    }
  }

  return NextResponse.json({ error: 'Unsupported extraction mode.' }, { status: 400 });
}
