import blueFlower from "../Images/BLUE-FLOWER.png";
import flowerOne from "../Images/FLOWER-1.png";
import pinkThree from "../Images/PINK-3.png";
import roseTwo from "../Images/ROSE-2.png";

export const proposalFlowerOptions = [
  { id: "rose-2", label: "ROSE-2", image: roseTwo },
  { id: "pink-3", label: "PINK-3", image: pinkThree },
  { id: "flower-1", label: "FLOWER-1", image: flowerOne },
  { id: "blue-flower", label: "BLUE-FLOWER", image: blueFlower },
] as const;
