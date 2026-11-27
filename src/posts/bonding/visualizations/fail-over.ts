import { css, html, LitElement, type CSSResultGroup, type HTMLTemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";

@customElement("bb-bonding-fail-over-visualization")
export class FailOverVisualizationElement extends LitElement {
	@state()
	private port1Status: PortStatus;
	@state()
	private port2Status: PortStatus;
	public constructor() {
		super();
		this.port1Status = "active";
		this.port2Status = "inactive";
	}
	protected render(): HTMLTemplateResult {
	    return html`
			<div class="port" data-state=${this.port1Status}>
				Port #1: ${this.port1Status}
				<div class="actions">
					<button
						@click=${() => {
							if (this.port2Status === "active") {
								this.port1Status = "inactive";
							} else {
								this.port1Status = "active";
							}
						}}
						?hidden=${this.port1Status !== "failed"}
					>
						Connect
					</button>
					<button
						@click=${() => {
							if (this.port2Status === "inactive") {
								this.port2Status = "active";
							}
							this.port1Status = "failed";
						}}
						?hidden=${this.port1Status === "failed"}
					>
						Disconnect
					</button>
				</div>
			</div>
			<div class="port" data-state=${this.port2Status}>
				Port #2: ${this.port2Status}
				<div class="actions">
					<button
						@click=${() => {
							if (this.port1Status === "active") {
								this.port2Status = "inactive";
							} else {
								this.port2Status = "active";
							}
						}}
						?hidden=${this.port2Status !== "failed"}
					>
						Connect
					</button>
					<button
						@click=${() => {
							if (this.port1Status === "inactive") {
								this.port1Status = "active";
							}
							this.port2Status = "failed";
						}}
						?hidden=${this.port2Status === "failed"}
					>
						Disconnect
					</button>
				</div>
			</div>
		`;
	}
	static styles?: CSSResultGroup = css`
		:host {
			display: flex;
			flex-direction: column;
			gap: .5rem;
		}
		.port {
			padding: 1rem;
			border: .01rem solid var(--state-color);

			&[data-state="active"] {
				--state-color: #0f0;
			}
			&[data-state="inactive"] {
				--state-color: #ccc;
			}
			&[data-state="failed"] {
				--state-color: #f00;
			}
		}
	`;
}

type PortStatus = "active" | "inactive" | "failed";
