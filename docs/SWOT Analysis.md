# SWOT ANALYSIS

| STRENGTHS                                                                                                     | WEAKNESSES                                                                                         |
| :------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------- |
| The planned local database keeps saved chats, reminders, and settings on the device                           | Developing several integrations at once spreads the team's time across too many services           |
| No own server needed                                                                                          | Depends on external AI providers                                                                   |
| Free choice of AI provider                                                                                    | Testing on three platforms                                                                         |
| A single desktop app can bring assignments, exam dates, and reminders together                                | Integration delays can leave less time for usability testing before a milestone                    |
| The team has clear roles across AI and integrations, interface design, and the desktop character and database | Shared work on integrations can leave ownership unclear when a task spans two roles                |
| The team already knows TypeScript and React                                                                   | The team needs time to learn Electron and SQLite                                                   |
| Two team members work on integrations, giving them someone to ask for a second opinion                        | Each specialist area has one main owner, so reviews or handoffs can stall when that person is busy |

| OPPORTUNITIES                                                                                      | THREATS                                                                                      |
| :------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| High interest in AI tools                                                                          | Service APIs change without notice                                                           |
| Classmates can test whether Luna makes assignments and exam dates easier to find                   | School data privacy requirements may limit what the app can share with external AI providers |
| Use at other schools                                                                               | Rising AI API prices                                                                         |
| Local AI models keep improving                                                                     | Wrong or made-up AI answers                                                                  |
| Project supervisors can help the team check priorities before the next milestone                   | Exams and deadlines in other subjects can reduce the time available for joint work           |
| Electron and SQLite documentation and examples can help the team get started with unfamiliar tools | Windows or macOS test machines may be harder to access close to a deadline                   |
| Existing school services give the team concrete workflows to prioritize for the MVP                | School services may restrict access or lack a test environment, delaying integration testing |

## Actions

1. Hold a 15-minute check-in each week. Each person shares what they finished, what they plan to do next, and where they need help.
2. Assign one owner and one reviewer to each milestone task.
3. Before the MVP milestone, agree on which integrations must work and track the rest as follow-up issues. Ask a few classmates to find an upcoming assignment using sample data, then use their feedback to choose what to fix first.
4. Assign someone to test on each target operating system and confirm access to test machines before every milestone.
