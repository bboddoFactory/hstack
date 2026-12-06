import React from 'react';
import { Project } from '../types';
export default function ProjectList({ projects, selectedId, onSelect }: { projects: Project[]; selectedId: string | null; onSelect(id: string): void }) {
  return <section><h2>Projects</h2>{projects.map(project => <button key={project.id} disabled={project.id === selectedId} onClick={() => onSelect(project.id)}>{project.name}</button>)}</section>;
}
