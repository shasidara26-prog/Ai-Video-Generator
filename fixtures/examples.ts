import { brief, type Plan } from "../packages/planner/index.ts";
type Row = [string, string, string, string, string, string];
function example(topic: string, duration: 30 | 45 | 60, rows: Row[]) {
  const input = brief.parse({ topic, duration });
  const scenes = rows.map(([id, narration]) => ({
    id,
    narration,
    claimIds: [id],
  }));
  const claims = scenes.map((s) => ({
    id: s.id,
    statement: s.narration,
    sourceIds: [],
  }));
  const storyboard = rows.map(([id, , spec, phrase, before, after]) => {
    const [component, action] = spec.split(".");
    return {
      id,
      component,
      before,
      after,
      cues: [{ phrase, occurrence: 1, action }],
    };
  });
  const plan: Plan = {
    script: { objective: topic, claims, scenes },
    storyboard,
  };
  return { input, plan };
}
const solar = example("How do solar panels power a lamp?", 45, [
  [
    "roof",
    "How can sunlight on a rooftop power a lamp in your room? Follow the energy from the roof to the switch.",
    "labeledDiagram.highlight",
    "lamp",
    "House with panels",
    "Highlight the unlit lamp",
  ],
  [
    "light",
    "Inside each panel are solar cells. When a cell absorbs light, that energy can free electrons to move.",
    "rayDiagram.emit",
    "absorbs light",
    "Solar cell cross section",
    "Rays reach cell and charges separate",
  ],
  [
    "circuit",
    "An electric field separates charges. Connect a closed circuit and an electric current can flow through the wires.",
    "pathAnimation.connect",
    "closed circuit",
    "Circuit has a gap",
    "Gap closes and current arrows move",
  ],
  [
    "inverter",
    "The panels supply direct current. An inverter converts it into alternating current for household appliances.",
    "signalComparison.revealOutput",
    "alternating current",
    "DC input trace",
    "AC output trace appears",
  ],
  [
    "lamp",
    "Now close the switch. The lamp converts electrical energy into light and heat, completing the journey from sunlight to room light.",
    "labeledDiagram.reveal",
    "close the switch",
    "Lamp off",
    "Lamp glows",
  ],
]);
const broken = structuredClone(solar);
broken.plan.storyboard[1].component = "unknown";
broken.plan.storyboard[2].cues[0].phrase = "open switch";
export const examples = {
  solar,
  broken,
  internet: example("How does a browser get a web page?", 30, [
    [
      "address",
      "When you type a website address, how does your browser find the right computer? A system called DNS helps find its network address.",
      "labeledDiagram.reveal",
      "DNS",
      "Domain name",
      "Network address appears",
    ],
    [
      "request",
      "The browser can then send a request to a server asking for the page. The information travels across networks in packets.",
      "network.request",
      "request",
      "Browser and server",
      "Packets travel to server",
    ],
    [
      "response",
      "The server sends a response back. Your browser uses that information to build the page you see.",
      "network.respond",
      "response",
      "Server receives request",
      "Response returns and page appears",
    ],
  ]),
  ai: example("How does a model learn from errors?", 60, [
    [
      "estimate",
      "Imagine teaching a computer to predict the price of a flat using its floor area. At first, the model starts with a guess about how size relates to price.",
      "prediction.predict",
      "guess",
      "Empty axes",
      "Estimated line through floor area chart",
    ],
    [
      "example",
      "We show it one training example with a known sale price. The model makes its prediction using the current line. Now we have two numbers we can compare.",
      "prediction.compare",
      "two numbers",
      "Predicted point",
      "Actual point appears above it",
    ],
    [
      "loss",
      "The gap between them tells us how far off the prediction was. A loss function turns mistakes like these into a score the training process tries to reduce.",
      "labeledDiagram.highlight",
      "gap",
      "Two points",
      "Distance marked",
    ],
    [
      "update",
      "Training adjusts the parameters that control the line. Small adjustments over many examples can make the line fit the training data more closely.",
      "prediction.adjust",
      "adjustments",
      "Initial line",
      "Line rotates toward examples",
    ],
    [
      "test",
      "But does it work for a new flat? We check predictions on examples held out of training. That helps us judge how well the model generalizes.",
      "prediction.predict",
      "new flat",
      "Training set",
      "Held out point revealed",
    ],
  ]),
  sky: example("Why is the sky blue?", 30, [
    [
      "sun",
      "Sunlight looks white, but it contains many colours. As it enters our atmosphere, light encounters tiny molecules of air.",
      "rayDiagram.emit",
      "many colours",
      "Sun",
      "Spectrum travels to air",
    ],
    [
      "scatter",
      "Those molecules scatter shorter wavelengths like blue more strongly than longer wavelengths like red, sending blue light in many directions.",
      "rayDiagram.scatter",
      "shorter wavelengths",
      "Parallel rays",
      "More blue paths scatter than red",
    ],
    [
      "eye",
      "When you look away from the Sun, some of that scattered light reaches your eyes. That is why the daytime sky looks blue.",
      "pathAnimation.move",
      "your eyes",
      "Observer looking up",
      "Blue paths reach observer",
    ],
  ]),
  rockets: example("How can a rocket accelerate in space?", 30, [
    [
      "vacuum",
      "A rocket can speed up even in empty space. So what does it push against when there is no air around it?",
      "labeledDiagram.zoom",
      "empty space",
      "Rocket above Earth",
      "Rocket in vacuum",
    ],
    [
      "gas",
      "The engine accelerates exhaust gases backwards through a nozzle. The rocket pushes on the gas as it leaves.",
      "forces.exhaust",
      "backwards",
      "Engine cross section",
      "Gas arrows point backwards",
    ],
    [
      "force",
      "The gas pushes back on the rocket with an equal and opposite force. That forward force is thrust. No atmosphere is needed.",
      "forces.thrust",
      "opposite force",
      "Exhaust arrow",
      "Opposite arrow on rocket",
    ],
  ]),
};
