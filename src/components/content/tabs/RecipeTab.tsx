import { toast } from 'sonner';
import { Clipboard, Wand2 } from 'lucide-react';
import { recipeCaption } from '../../../lib/templates';
import type { Recipe } from '../../../lib/types';
import { copyText } from '../../../lib/utils';
import { DraftInput, DraftTextarea } from '../../ui/DraftField';
import { Button, Field } from '../../ui/primitives';
import { SectionTitle, type TabProps } from '../shared';

const EMPTY: Recipe = { ingredients: [], steps: [] };

export default function RecipeTab({ item, save }: TabProps) {
  const recipe = item.recipe ?? EMPTY;
  const update = (changes: Partial<Recipe>) => void save({ recipe: { ...recipe, ...changes } });
  const num = (v: string) => (v.trim() === '' ? undefined : Math.max(0, Number(v) || 0));
  const caption = () => recipeCaption(item, recipe);

  return (
    <div className="space-y-6">
      <SectionTitle emoji="👩‍🍳" title="Recipe card" subtitle="Keep the recipe with the video — and turn it into a caption in one click" />
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Serves">
          <DraftInput type="number" min={0} value={recipe.servings?.toString() ?? ''} onCommit={(v) => update({ servings: num(v) })} placeholder="4" />
        </Field>
        <Field label="Prep (min)">
          <DraftInput type="number" min={0} value={recipe.prepMins?.toString() ?? ''} onCommit={(v) => update({ prepMins: num(v) })} placeholder="15" />
        </Field>
        <Field label="Cook (min)">
          <DraftInput type="number" min={0} value={recipe.cookMins?.toString() ?? ''} onCommit={(v) => update({ cookMins: num(v) })} placeholder="30" />
        </Field>
        <Field label="Cuisine">
          <DraftInput value={recipe.cuisine ?? ''} onCommit={(v) => update({ cuisine: v || undefined })} placeholder="Mughlai" />
        </Field>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Ingredients" hint="One per line">
          <DraftTextarea
            rows={8}
            value={recipe.ingredients.join('\n')}
            onCommit={(v) => update({ ingredients: v.split('\n').map((s) => s.trim()).filter(Boolean) })}
            placeholder={'500 g chicken\n1 cup curd\n2 tsp garam masala'}
          />
        </Field>
        <Field label="Method" hint="One step per line">
          <DraftTextarea
            rows={8}
            value={recipe.steps.join('\n')}
            onCommit={(v) => update({ steps: v.split('\n').map((s) => s.trim()).filter(Boolean) })}
            placeholder={'Marinate for 2 hours\nSear on high heat\nSimmer in gravy'}
          />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          icon={<Clipboard className="h-4 w-4" />}
          onClick={async () => {
            if (await copyText(caption())) toast.success('Recipe caption copied 📋');
          }}
        >
          Copy as caption
        </Button>
        <Button
          variant="primary"
          icon={<Wand2 className="h-4 w-4" />}
          onClick={() => {
            void save({ caption: caption() });
            toast.success('Caption updated — see the Publish tab ✨');
          }}
        >
          Use as post caption
        </Button>
      </div>
    </div>
  );
}
