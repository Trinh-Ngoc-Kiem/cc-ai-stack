// Terminal rendering of the flow with @clack/prompts.
import * as clack from '@clack/prompts';
import { BACK, CANCEL, type Prompter, type Request } from './flow';

const BACK_ID = '__back';
// Typed into a text prompt to return to the previous question.
const BACK_TEXT = '<';

export const clackPrompter = (): Prompter => ({
  async ask(request: Request) {
    const { kind, message, initial, canGoBack, backLabel, validate } = request;
    const options = [
      ...(request.choices ?? []).map((c) => ({ value: c.id, label: c.label, hint: c.hint })),
      ...(canGoBack && kind !== 'text' ? [{ value: BACK_ID, label: backLabel, hint: undefined }] : []),
    ];

    if (kind === 'select') {
      const answer = await clack.select({ message, options, initialValue: String(initial), maxItems: 12 });
      if (clack.isCancel(answer)) return CANCEL;
      return answer === BACK_ID ? BACK : String(answer);
    }

    if (kind === 'multi') {
      for (;;) {
        const answer = await clack.multiselect({
          message,
          options,
          initialValues: [initial].flat().map(String),
          required: false,
          maxItems: 12,
        });
        if (clack.isCancel(answer)) return CANCEL;
        const values = (answer as string[]).map(String);
        if (values.includes(BACK_ID)) return BACK;
        const problem = validate?.(values);
        if (!problem) return values;
        clack.log?.warn(problem);
      }
    }

    const answer = await clack.text({
      message: canGoBack ? `${message}  (${BACK_TEXT} = ${backLabel})` : message,
      placeholder: String(initial),
      defaultValue: String(initial),
      validate: (value) =>
        canGoBack && value === BACK_TEXT ? undefined : validate?.(value || String(initial)),
    });
    if (clack.isCancel(answer)) return CANCEL;
    if (canGoBack && answer === BACK_TEXT) return BACK;
    return String(answer || initial);
  },
});
