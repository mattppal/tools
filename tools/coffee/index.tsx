import { useToolPath } from "../../src/router.tsx";
import { BeansPage } from "./beans.tsx";
import { BrewsPage } from "./brews.tsx";

export default function Coffee() {
	switch (useToolPath()) {
		case "/beans":
			return <BeansPage />;
		default:
			return <BrewsPage />;
	}
}
